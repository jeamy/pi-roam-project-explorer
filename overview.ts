// The overview's data: every project with its own sessions, its state and when something last happened there. Plain
// data, no page code. A session counts for the nearest project above it only, so one running session shows once.

export type State = "working" | "attention" | "done" | "none";
export const STATES = ["working", "attention", "done", "none"] as const satisfies readonly State[];

export type SessionInfo = {
	readonly id: string;
	readonly name: string;
	readonly state: Exclude<State, "none">;
	/** When it was last active; an archived one: when it was archived. */
	readonly at: number;
	readonly archived: boolean;
};
export type ProjectInfo = {
	readonly id: string;
	/** The machine of the Pi it is in, and that Pi's address where it is another one than the page's. */
	readonly machine?: string | undefined;
	readonly base?: string | undefined;
	/** Empty for the sessions in no project. */
	readonly name: string;
	/** The names of the places above it, Pi's own left out. */
	readonly where: readonly string[];
	readonly state: State;
	/** Its sessions' newest activity, archived ones only where it has no other; 0 for none. */
	readonly at: number;
	/** The newest first, archived ones last. */
	readonly sessions: readonly SessionInfo[];
};

type Path = readonly { readonly workspace: string; readonly name: string }[];
export type PlaceRow = {
	readonly workspace: string;
	readonly name: string;
	readonly path: Path;
	readonly activity?: { readonly attention: string; readonly touchedAt: number } | undefined;
};
export type ArchivedSession = {
	readonly workspace: string;
	readonly name: string;
	readonly parent: string;
	readonly archivedAt: number;
};

export function stateOf(attention: string | undefined): SessionInfo["state"] {
	if (attention === "working") return "working";
	return attention === "failed" || attention === "needs-you" ? "attention" : "done";
}

/** The state several sessions have together: what runs before what needs someone before what is done. */
export function stateOfAll(sessions: readonly { readonly state: State }[]): State {
	return STATES.find((state) => sessions.some((session) => session.state === state)) ?? "none";
}

/**
 * The projects with a session, and those without one that hold no other project (a group of projects is no project to
 * work in); the sessions in no project come as one entry without a name.
 */
export function projectsOf(
	projects: readonly PlaceRow[],
	sessions: readonly PlaceRow[],
	archived: readonly ArchivedSession[],
): ProjectInfo[] {
	const known = new Set(projects.map((project) => project.workspace));
	const holding = new Set(projects.map((project) => project.path.at(-2)?.workspace));
	const byProject = new Map<string, SessionInfo[]>();
	const add = (parent: string | undefined, session: SessionInfo) => {
		const at = parent !== undefined && known.has(parent) ? parent : "";
		byProject.set(at, [...(byProject.get(at) ?? []), session]);
	};
	// A place of another kind between them (a plugin's, holding its agents) is no project of its own.
	for (const { workspace: id, name, path, activity } of sessions)
		add(path.slice(0, -1).findLast((place) => known.has(place.workspace))?.workspace, {
			...{ id, name, state: stateOf(activity?.attention), at: activity?.touchedAt ?? 0, archived: false },
		});
	for (const { workspace: id, name, parent, archivedAt: at } of archived)
		add(parent, { id, name, state: "done", at, archived: true });
	const infoOf = (id: string, name: string, where: readonly string[]): ProjectInfo => {
		const own = (byProject.get(id) ?? []).sort((a, b) => Number(a.archived) - Number(b.archived) || b.at - a.at);
		return { id, name, where, state: stateOfAll(own), at: own[0]?.at ?? 0, sessions: own };
	};
	return [
		...projects
			.map(({ workspace, name, path }) =>
				infoOf(
					workspace,
					name,
					path.slice(1, -1).map((place) => place.name),
				),
			)
			.filter((project) => project.sessions.length > 0 || !holding.has(project.id)),
		...(byProject.has("") ? [infoOf("", "", [])] : []),
	];
}

export type Order = "activity" | "name";

/** The projects `search` finds (every word, in the project's, a place's or a session's name), in `order`. */
export function shownOf(projects: readonly ProjectInfo[], search: string, order: Order): ProjectInfo[] {
	const words = search.toLowerCase().split(/\s+/).filter(Boolean);
	return projects
		.filter(({ name, machine, where, sessions }) => {
			const text = [name, machine ?? "", ...where, ...sessions.map((session) => session.name)]
				.join("\n")
				.toLowerCase();
			return words.every((word) => text.includes(word));
		})
		.sort((a, b) => (order === "activity" ? b.at - a.at : 0) || a.name.localeCompare(b.name));
}
