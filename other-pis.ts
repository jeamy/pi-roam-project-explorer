// What the server answers of the Pis whose projects and sessions the overview shows besides its own (`config.ts`).

import type { ArchivedSession, PlaceRow } from "./overview.ts";

/** A workspace of another Pi's store: a project, a session or its top one. */
export type StoredPlace = {
	readonly id: string;
	readonly kind: string;
	readonly name: string;
	readonly parent: string;
	readonly touchedAt: number;
	readonly attention: string;
	/** When it was archived itself; 0 for one that wasn't. */
	readonly archivedAt: number;
	/** Whether it is archived, itself or with a place above it. */
	readonly archived: boolean;
};
export type OtherPi = {
	readonly name: string;
	readonly url: string;
	/** Why it could not be read; its places are then none. */
	readonly error: string;
	readonly places: readonly StoredPlace[];
};
/** What the kind's `others` answers: this Pi's own machine (empty: one not named above) and the other Pis. */
export type Others = { readonly here: string; readonly others: readonly OtherPi[] };

const PI = "pi.things.pi";
const PROJECT = "pi.coding.project";
const SESSION = "pi.sessions.session";

/** The places in the form the overview reads its own Pi's in, and the id of the Pi's top place. */
export function rowsOfPlaces(places: readonly StoredPlace[]) {
	const byId = new Map(places.map((place) => [place.id, place]));
	const pathOf = (place: StoredPlace) => {
		const path: { workspace: string; name: string }[] = [];
		const seen = new Set<string>();
		for (let at: StoredPlace | undefined = place; at !== undefined && !seen.has(at.id); at = byId.get(at.parent)) {
			seen.add(at.id);
			path.unshift({ workspace: at.id, name: at.name });
		}
		return path;
	};
	const live = (kind: string): PlaceRow[] =>
		places
			.filter((place) => place.kind === kind && !place.archived)
			.map((place) => ({
				...{ workspace: place.id, name: place.name, path: pathOf(place) },
				activity: { attention: place.attention, touchedAt: place.touchedAt },
			}));
	const archived: ArchivedSession[] = places
		.filter((place) => place.kind === SESSION && place.archivedAt > 0 && byId.get(place.parent)?.archived !== true)
		.map(({ id, name, parent, archivedAt }) => ({ workspace: id, name, parent, archivedAt }));
	return {
		pi: places.find((place) => place.kind === PI)?.id ?? "",
		projects: live(PROJECT),
		sessions: live(SESSION),
		archived,
	};
}
