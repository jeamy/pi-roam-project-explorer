// Another Pi's stored places in the overview's form, and the answer when one can't be read.
import assert from "node:assert/strict";
import { it } from "node:test";
import { parseConfig } from "../config.ts";
import { rowsOfPlaces, type StoredPlace } from "../other-pis.ts";
import { projectsOf } from "../overview.ts";
import { readOthers } from "../read-pi.ts";

const place = (id: string, kind: string, parent: string, more: Partial<StoredPlace> = {}): StoredPlace => ({
	...{ id, kind: `pi.${kind}`, name: id, parent, touchedAt: 5, attention: "none", archivedAt: 0, archived: false },
	...more,
});
const PLACES = [
	place("pi", "things.pi", ""),
	place("shop", "coding.project", "pi"),
	place("api", "coding.project", "shop"),
	// An agent's session in another plugin's place counts for the project around that.
	place("table", "other.seats", "api"),
	place("agent", "sessions.session", "table", { touchedAt: 7 }),
	place("run", "sessions.session", "api", { attention: "working", touchedAt: 9 }),
	place("old", "sessions.session", "shop", { archivedAt: 3, archived: true }),
	place("gone", "coding.project", "pi", { archivedAt: 4, archived: true }),
	place("in gone", "sessions.session", "gone", { archived: true }),
	place("loose", "sessions.session", "pi"),
];

it("reads projects, sessions and archived ones, and nothing inside an archived project", () => {
	const { projects, sessions, archived } = rowsOfPlaces(PLACES);
	assert.deepEqual(
		projectsOf(projects, sessions, archived).map(({ id, state, where, sessions: own }) => [
			id,
			state,
			where.join("/"),
			own.map((session) => session.id).join(),
		]),
		[
			["shop", "done", "", "old"],
			["api", "working", "shop", "run,agent"],
			["", "done", "", "loose"],
		],
	);
});

const PIS = ["desk", "laptop"].map((name) => ({ name, hostname: name, ssh: name, url: `https://${name}.example/` }));
const config = async () => parseConfig(JSON.stringify({ pis: PIS }), "file");

it("refuses settings it can't use, naming what is wrong", () => {
	assert.deepEqual(parseConfig("{}", "file"), { folders: [], pis: [] });
	assert.throws(() => parseConfig("{", "file"), /file: no valid JSON/);
	const pis = (change: object) => JSON.stringify({ pis: [{ ...PIS[0], ...change }] });
	assert.throws(() => parseConfig(pis({ ssh: "-oProxyCommand=x" }), "file"), /ssh is no host/);
	assert.throws(() => parseConfig(pis({ url: "javascript:alert(1)" }), "file"), /no web address/);
	assert.throws(() => parseConfig(pis({ name: "" }), "file"), /name is missing/);
});

it("reads the machine it isn't on, keeps the answer a while, and says why one failed", async () => {
	const asked: string[] = [];
	const at = 1_000_000;
	const fails = async ({ name }: { name: string }) => {
		asked.push(name);
		throw new Error("no route");
	};
	const answer = await readOthers(at, fails, "desk", config);
	assert.equal(answer.here, "desk");
	assert.deepEqual(
		answer.others.map(({ name, error, places }) => [name, error, places.length]),
		[["laptop", "no route", 0]],
	);
	await readOthers(at + 5_000, fails, "desk", config);
	assert.deepEqual(asked, ["laptop"]);
	assert.equal((await readOthers(at + 20_000, async () => PLACES, "laptop", config)).others[0]?.name, "desk");
});
