// A folder's entries and a file's text on a machine, as the explorer asks for them: one folder at a time,
// as the reader opens it. Read only.

import { type Context, invalid } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import type { Entry, FileText, Listing } from "./contract.ts";
import { isWithin } from "./marks.ts";
import { messages } from "./messages.ts";

const MAX_ENTRIES = 5_000;
export const MAX_BYTES = 900_000;

/** What a call on a machine answered; its failure in words the reader gets. */
export function must<T>(result: { ok: true; value: T } | { ok: false; error: Error }): T {
	if (result.ok) return result.value;
	throw invalid("args", `explorer: ${result.error.message}`, {
		message: messages.message("failed", result.error.message),
	});
}

/** The usual names of a folder for projects, in the home folder. */
const USUAL = ["programming", "programme", "projects", "projekte", "code", "dev", "src", "repos"];

/**
 * Where projects are on a machine with home folder `home`: those of `more` (`~/` the home folder) and the usual folders
 * it has, else its home.
 */
export async function basesOf(
	env: ExecutionEnv,
	home: string,
	more: readonly string[],
	context: Context,
): Promise<string[]> {
	const found = await Promise.all(
		[...more.map((path) => path.replace(/^~(?=\/|$)/, home)), ...USUAL.map((name) => `${home}/${name}`)].map(
			async (path) => {
				// As the machine spells it: a session's folder is, too.
				const real = await env.canonicalPath(path, context);
				if (!real.ok) return undefined;
				const info = await env.fileInfo(real.value, context);
				return info.ok && info.value.kind === "directory" ? real.value : undefined;
			},
		),
	);
	const bases = [...new Set(found.filter((path) => path !== undefined))];
	const outer = bases.filter((path) => !bases.some((other) => other !== path && isWithin(other, path)));
	return outer.length > 0 ? outer : [home];
}

/** The entries right in `folder`, folders first, each by name; `repo`: it is a git repository. */
export async function listFolder(env: ExecutionEnv, folder: string, context: Context): Promise<Listing> {
	const found = must(await env.listDir(folder, context));
	const entries: Entry[] = await Promise.all(
		found
			.filter(({ name }) => name !== ".git")
			.map(async ({ name, kind, path }) => ({
				name,
				dir: kind === "directory" || (kind === "symlink" && (await leadsToFolder(env, path, context))),
			})),
	);
	entries.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name, undefined, { numeric: true }));
	return {
		repo: found.some(({ name }) => name === ".git"),
		entries: entries.slice(0, MAX_ENTRIES),
		more: Math.max(0, entries.length - MAX_ENTRIES),
	};
}

async function leadsToFolder(env: ExecutionEnv, link: string, context: Context): Promise<boolean> {
	const real = await env.canonicalPath(link, context);
	if (!real.ok) return false;
	const info = await env.fileInfo(real.value, context);
	return info.ok && info.value.kind === "directory";
}

/** Whether file `path` is one that holds passwords by its name: never shown, nor its changes. */
export const isSecret = (path: string) => /(^|\/)\.env(\.[^/]*)?$/.test(path);

/** The text of file `path`, or why it isn't shown. */
export async function readText(env: ExecutionEnv, path: string, context: Context): Promise<FileText> {
	const real = must(await env.canonicalPath(path, context));
	if (isSecret(path) || isSecret(real)) return { kind: "secret" };
	const info = await env.fileInfo(real, context);
	// A pipe or a device is no kind it knows: it would never end.
	if (!info.ok && info.error.code === "invalid") return { kind: "binary" };
	const { kind, size } = must(info);
	if (kind !== "file") return { kind: "binary" };
	if (size > MAX_BYTES) return { kind: "large" };
	const bytes = must(await env.readBinaryFile(real, context));
	return bytes.includes(0) ? { kind: "binary" } : { kind: "text", text: new TextDecoder().decode(bytes) };
}
