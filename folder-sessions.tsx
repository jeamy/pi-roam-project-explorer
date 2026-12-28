// The sessions the reader may see, each with where its main conversation works, live. A session's folder is
// its agent thing's, one hold per session, so each is read by a component of its own that draws nothing.

import { RolePlaces, type SessionId } from "@earendil-works/pi-roam/v1";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SessionAt } from "./marks.ts";
import { SESSION_PLACES } from "./places.ts";
import { type Place, samePlace } from "./roots.tsx";

const LIST = ["list"] as const;

type Told = (session: SessionId, at: Place | undefined) => void;

/** The sessions working on `machine` with their folders there, and what must be drawn for them to be read. */
export function useFolderSessions(machine: string | undefined) {
	const places = useHeld(RolePlaces, SESSION_PLACES, LIST);
	const rows = places.kind === "ready" ? places.held.data.list.rows : undefined;
	const [found, setFound] = useState<ReadonlyMap<SessionId, Place>>(new Map());
	const told = useCallback<Told>((session, at) => {
		setFound((last) => {
			if (samePlace(last.get(session), at)) return last;
			const next = new Map(last);
			if (at === undefined) next.delete(session);
			else next.set(session, at);
			return next;
		});
	}, []);
	const sessions = useMemo(() => {
		const here: SessionAt[] = [];
		for (const row of rows ?? []) {
			// The list holds only workspaces of the session kind.
			const at = found.get(row.workspace as SessionId);
			if (at !== undefined && at.machine === machine)
				here.push({ folder: at.folder, working: row.activity?.attention === "working" });
		}
		return here;
	}, [rows, found, machine]);
	const readers = rows?.map((row) => (
		<PlaceOf key={row.workspace} onTold={told} session={row.workspace as SessionId} />
	));
	return { sessions, readers };
}

function PlaceOf({ session, onTold }: { readonly session: SessionId; readonly onTold: Told }) {
	const where = useConversationLocation(session, undefined);
	// The same object while it says the same (`useConversationLocation`).
	const at = where.kind === "ready" ? (where.chosen ?? undefined) : undefined;
	useEffect(() => onTold(session, at), [session, at, onTold]);
	useEffect(() => () => onTold(session, undefined), [session, onTold]);
	return null;
}
