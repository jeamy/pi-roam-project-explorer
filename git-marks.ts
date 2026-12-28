// What the tree shows of the repositories' states, and a diff's text read into its files and lines. Plain data.

import type { GitState, GitStatus } from "./contract.ts";
import { isWithin } from "./marks.ts";

/** A repository's state, looked up by full path. */
export type GitIndex = {
	readonly status: GitStatus;
	readonly states: ReadonlyMap<string, GitState>;
	/** The folders with a change at any level below them. */
	readonly changed: ReadonlySet<string>;
};

export function indexOf(status: GitStatus): GitIndex {
	const states = new Map<string, GitState>();
	const changed = new Set<string>();
	for (const { path, state } of status.files) {
		const full = `${status.root}/${path.replace(/\/$/, "")}`;
		states.set(full, state);
		for (let at = parentOf(full); isWithin(status.root, at) && !changed.has(at); at = parentOf(at)) changed.add(at);
	}
	return { status, states, changed };
}

const parentOf = (path: string) => path.slice(0, path.lastIndexOf("/"));

/** The repository `path` is in: the innermost of `repos`. */
export function repoOf(path: string, repos: readonly GitIndex[]): GitIndex | undefined {
	let found: GitIndex | undefined;
	for (const repo of repos)
		if (isWithin(repo.status.root, path) && repo.status.root.length > (found?.status.root.length ?? -1)) found = repo;
	return found;
}

/** The state of `path`, its own or that of the new folder it is in; `inside`: a folder with changes below it. */
export function gitStateOf(path: string, repos: readonly GitIndex[]): GitState | "inside" | undefined {
	const repo = repoOf(path, repos);
	if (repo === undefined) return undefined;
	const own = repo.states.get(path);
	if (own !== undefined) return own;
	if (repo.changed.has(path)) return "inside";
	for (let at = parentOf(path); at.length > repo.status.root.length; at = parentOf(at))
		if (repo.states.get(at) === "untracked") return "untracked";
	return undefined;
}

/** The names of the files deleted right in `folder`. */
export function deletedIn(folder: string, repos: readonly GitIndex[]): readonly string[] {
	const repo = repoOf(folder, repos);
	if (repo === undefined || !repo.changed.has(folder)) return [];
	return [...repo.states]
		.filter(([path, state]) => state === "deleted" && parentOf(path) === folder)
		.map(([path]) => path.slice(folder.length + 1));
}

export type DiffLine = {
	readonly kind: "add" | "remove" | "same" | "hunk" | "note";
	readonly text: string;
	/** Its line number before and after the change. */
	readonly old?: number;
	readonly new?: number;
};
export type DiffFile = { readonly path: string; readonly lines: readonly DiffLine[] };

/** A `git diff`'s text by file. */
export function parseDiff(text: string): readonly DiffFile[] {
	const files: { path: string; lines: DiffLine[] }[] = [];
	let file: { path: string; lines: DiffLine[] } | undefined;
	let old = 0;
	let added = 0;
	// The hunk's lines still to come on each side: within a hunk, `--- x` is a removed line, not a head.
	let oldLeft = 0;
	let newLeft = 0;
	const lines = text.split("\n");
	if (lines.at(-1) === "") lines.pop();
	for (const line of lines) {
		if (file !== undefined && (oldLeft > 0 || newLeft > 0)) {
			const code = line.slice(1);
			if (line.startsWith("+")) {
				file.lines.push({ kind: "add", text: code, new: added++ });
				newLeft--;
			} else if (line.startsWith("-")) {
				file.lines.push({ kind: "remove", text: code, old: old++ });
				oldLeft--;
			} else if (line.startsWith("\\")) {
				file.lines.push({ kind: "note", text: line });
			} else {
				file.lines.push({ kind: "same", text: code, old: old++, new: added++ });
				oldLeft--;
				newLeft--;
			}
			continue;
		}
		if (line.startsWith("diff --git ")) {
			file = { path: / b\/(.*)$/.exec(line)?.[1] ?? line, lines: [] };
			files.push(file);
			continue;
		}
		if (file === undefined) continue;
		const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
		if (hunk !== null) {
			old = Number(hunk[1]);
			oldLeft = Number(hunk[2] ?? 1);
			added = Number(hunk[3]);
			newLeft = Number(hunk[4] ?? 1);
			file.lines.push({ kind: "hunk", text: line });
		} else if (line.startsWith("+++ b/") || line.startsWith("--- a/")) {
			// Git ends a name holding a space with a tab here.
			file.path = line.slice(6).replace(/\t$/, "");
		} else if (!/^(index |--- |\+\+\+ )/.test(line)) file.lines.push({ kind: "note", text: line });
	}
	return files;
}
