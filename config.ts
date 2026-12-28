// What an owner may set for this Pi, in a file only they can write: more folders to start in, and other Pis to show in
// the overview. Without the file, neither.
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/** Another Pi: `ssh` a host of the server user's `~/.ssh/config`, `url` where it opens in a browser. */
export type PiMachine = {
	readonly name: string;
	/** Its own `hostname`: on it, this entry is the Pi itself, so one file serves every machine. */
	readonly hostname: string;
	readonly ssh: string;
	readonly url: string;
};
export type Config = { readonly folders: readonly string[]; readonly pis: readonly PiMachine[] };

export const CONFIG_FILE = join(
	process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"),
	"pi-roam-plugins",
	"project-explorer.json",
);

/** The file's settings; none where it isn't there. Throws in words where it can't be used. */
export async function readConfig(file = CONFIG_FILE): Promise<Config> {
	let text: string;
	try {
		text = await readFile(file, "utf8");
	} catch (error) {
		if ((error as { code?: string }).code === "ENOENT") return { folders: [], pis: [] };
		throw error;
	}
	return parseConfig(text, file);
}

export function parseConfig(text: string, file: string): Config {
	const wrong = (why: string) => new Error(`${file}: ${why}`);
	let read: unknown;
	try {
		read = JSON.parse(text);
	} catch {
		throw wrong("no valid JSON");
	}
	const { folders = [], pis = [] } = (read ?? {}) as { folders?: unknown; pis?: unknown };
	if (!Array.isArray(folders) || !folders.every((each) => typeof each === "string"))
		throw wrong('"folders" must be a list of paths');
	if (!Array.isArray(pis)) throw wrong('"pis" must be a list');
	return {
		folders,
		pis: pis.map((each: Record<string, unknown>, at) => {
			const field = (name: string) => {
				const value = each?.[name];
				if (typeof value !== "string" || value === "") throw wrong(`pis[${at}].${name} is missing`);
				return value;
			};
			const pi = { name: field("name"), hostname: field("hostname"), ssh: field("ssh"), url: field("url") };
			// It is handed to ssh as an argument: never an option.
			if (!/^[\w.][\w.@:-]*$/.test(pi.ssh)) throw wrong(`pis[${at}].ssh is no host`);
			if (!/^https?:\/\//.test(pi.url) || !URL.canParse(pi.url)) throw wrong(`pis[${at}].url is no web address`);
			return { ...pi, url: pi.url.replace(/\/+$/, "") };
		}),
	};
}
