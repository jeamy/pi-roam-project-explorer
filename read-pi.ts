// Reads another Pi's projects and sessions from its store over SSH: names, places and times, no conversation. The store
// is opened read only. Its tables are Pi's own and no API: an update may change them, and the read then fails with why.

import { spawn } from "node:child_process";
import { hostname } from "node:os";
import { type Config, type PiMachine, readConfig } from "./config.ts";
import type { OtherPi, Others, StoredPlace } from "./other-pis.ts";

const SCRIPT = `
import json, os, sqlite3
store = os.path.expanduser("~/.local/share/pi/pis/default/server/store.sqlite")
db = sqlite3.connect("file:" + store + "?mode=ro", uri=True, timeout=5)
rows = db.execute(
    'select workspace, kind, name, parent, touchedAt, attention, archivedAt, archived'
    ' from "pi.things.store:pi.things.workspaces"'
    " where kind in ('pi.things.pi', 'pi.coding.project', 'pi.sessions.session')"
)
keys = ["id", "kind", "name", "parent", "touchedAt", "attention", "archivedAt", "archived"]
print(json.dumps([dict(zip(keys, [*row[:7], bool(row[7])])) for row in rows]))
`;

/** How long an answer serves every page asking. */
const FRESH_MS = 15_000;

function read(machine: PiMachine): Promise<readonly StoredPlace[]> {
	return new Promise((resolve, reject) => {
		const options = ["-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8"];
		const child = spawn("ssh", [...options, machine.ssh, "python3 -"], { timeout: 20_000 });
		let out = "";
		let err = "";
		child.stdout.setEncoding("utf8").on("data", (text: string) => {
			out += text;
		});
		child.stderr.setEncoding("utf8").on("data", (text: string) => {
			err = (err + text).slice(-2_000);
		});
		child.on("error", reject);
		child.on("close", (code) => {
			if (code !== 0) return reject(new Error(err.trim().split("\n").at(-1) || `ssh ended with ${code}`));
			try {
				resolve(JSON.parse(out) as readonly StoredPlace[]);
			} catch (error) {
				reject(error);
			}
		});
		child.stdin.on("error", () => {});
		child.stdin.end(SCRIPT);
	});
}

let last: { readonly at: number; readonly answer: Promise<Others> } | undefined;

/** Every other Pi's places, one that can't be read with why. */
export function readOthers(
	now = Date.now(),
	readOne = read,
	host = hostname(),
	config: () => Promise<Config> = readConfig,
): Promise<Others> {
	if (last !== undefined && now - last.at < FRESH_MS) return last.answer;
	const answer = config().then(({ pis }) => ask(pis, readOne, host));
	last = { at: now, answer };
	// One that failed is asked again: the file may be right by then.
	answer.catch(() => {
		last = undefined;
	});
	return answer;
}

function ask(pis: readonly PiMachine[], readOne: typeof read, host: string): Promise<Others> {
	return Promise.all(
		pis
			.filter((machine) => machine.hostname !== host)
			.map(async (machine): Promise<OtherPi> => {
				const { name, url } = machine;
				try {
					return { name, url, error: "", places: await readOne(machine) };
				} catch (error) {
					return { name, url, error: error instanceof Error ? error.message : String(error), places: [] };
				}
			}),
	).then((others) => ({ here: pis.find((machine) => machine.hostname === host)?.name ?? host, others }));
}
