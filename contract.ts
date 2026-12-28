import { arr, editor, method, obj, participant, str, viewer } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { messages } from "./messages.ts";
import { projectExplorerPlugin } from "./plugin.ts";

export const ExplorerView = projectExplorerPlugin.view("explorer");

const Path = str({ min: 1, max: 4_000 });
/** A path on a machine; who may read it is the machine's to say, for each caller (`machine.ts`). */
const At = obj({ machine: MachineId, path: Path });
const Answer = str({ max: 2_000_000 });

export const ExplorerKind = projectExplorerPlugin.thing("explorer", {
	version: 1,
	make: { atLeast: editor },
	methods: {
		/** The folders projects are in on a machine: where an explorer in no project starts. */
		bases: method(MachineId, arr(Path)),
		/** A folder's entries, as JSON (`Listing`). */
		list: method(At, Answer),
		/** A file's text, as JSON (`FileText`). */
		file: method(At, Answer),
		/** The state of the git repository a folder is in, as JSON (`GitStatus`; `null`: in none). */
		status: method(At, Answer),
		/** What changed since the last commit in a repository, or in its file `path`, as JSON (`DiffText`). */
		diff: method(obj({ machine: MachineId, repo: Path, path: str({ max: 4_000 }) }), Answer),
		/** The projects and sessions of the Pis on the other machines, as JSON (`Others`). */
		others: method(str({ max: 0 }), Answer),
	},
	ticks: {
		read: { label: messages.message("tickRead"), atLeast: viewer },
		write: {
			label: messages.message("tickWrite"),
			gives: ["read", "bases", "list", "file", "status", "diff", "others"],
			atLeast: participant,
		},
	},
});

export type Entry = { readonly name: string; readonly dir: boolean };
export type Listing = { readonly repo: boolean; readonly entries: readonly Entry[]; readonly more: number };
export type FileText =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "binary" | "large" | "secret" };

export type GitState = "modified" | "added" | "untracked" | "deleted" | "renamed" | "conflict";
export type GitStatus = {
	/** The repository's own folder. */
	readonly root: string;
	readonly branch: string;
	/** Commits here and not on the remote, and the other way round, as of the last fetch. */
	readonly ahead: number;
	readonly behind: number;
	/** By path from `root`; an untracked folder is one entry, its path ending in `/`. */
	readonly files: readonly { readonly path: string; readonly state: GitState }[];
};
export type DiffText =
	| { readonly kind: "diff"; readonly diff: string; readonly cut: boolean }
	| { readonly kind: "large" | "secret" };
