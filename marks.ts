// How a folder is marked for the sessions working in it: `active` (an agent runs there now, red) before `open` (a
// session that is not archived, green). Plain data, no page code.

import { type State, stateOf, stateOfAll } from "./overview.ts";

export type SessionAt = { readonly folder: string; readonly working: boolean };
export type FolderMark = "active" | "open" | undefined;

/** Whether `path` is `folder` or lies below it (`/a/bc` is not below `/a/b`). */
export function isWithin(folder: string, path: string): boolean {
	const base = folder.replace(/\/+$/, "");
	const at = path.replace(/\/+$/, "");
	return at === base || at.startsWith(`${base}/`);
}

/** The mark of `folder`, for the sessions working in it or in a folder below it. */
export function markOfFolder(folder: string, sessions: readonly SessionAt[]): FolderMark {
	const here = sessions.filter((session) => isWithin(folder, session.folder));
	if (here.some((session) => session.working)) return "active";
	return here.length > 0 ? "open" : undefined;
}

/** What a session's row says of where it is and what happens in it (a `RolePlaceRow`). */
export type SessionRow = {
	readonly path: readonly { readonly workspace: string }[];
	readonly activity?: { readonly attention: string; readonly touchedAt: number } | undefined;
};

/** The state of the place `workspace` and its newest activity, for the sessions at any level below it. */
export function statusOfPlace(workspace: string, sessions: readonly SessionRow[]): { state: State; at: number } {
	const here = sessions.filter(({ path }) => path.some((place) => place.workspace === workspace));
	return {
		state: stateOfAll(here.map(({ activity }) => ({ state: stateOf(activity?.attention) }))),
		at: Math.max(0, ...here.map(({ activity }) => activity?.touchedAt ?? 0)),
	};
}
