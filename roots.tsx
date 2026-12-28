// Where an explorer starts: in a project (or below one) at that project's folder, on the machine it is on; elsewhere on
// the machine the reader picks, at the folders projects are in there and at the Pi Roam projects' folders outside them.
// A project's folder is its own session defaults', one hold per project, so each is read by a component of its own that
// draws nothing.

import { idOf, PI_WORKSPACE, RolePlaces, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { type SessionDefaults, SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import { useHeld, useThings } from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useCallback, useEffect, useMemo, useState } from "react";
import { isWithin } from "./marks.ts";
import { PROJECT_PLACES } from "./places.ts";

const LIST = ["list"] as const;

/** A folder on a machine. */
export type Place = { readonly machine: MachineId; readonly folder: string };

export function samePlace(a: Place | undefined, b: Place | undefined): boolean {
	return a?.machine === b?.machine && a?.folder === b?.folder;
}

/** The project an explorer at a place is in: loading, none, or one with its folder (none: it has none of its own). */
export type InProject =
	| { readonly kind: "loading" }
	| { readonly kind: "none" }
	| { readonly kind: "project"; readonly at: Place | undefined };

export function useProject(workspace: WorkspaceId): InProject {
	const nearest = useNearestDefaults(workspace);
	const top = useThings(PI_WORKSPACE, { kind: SessionDefaultsKind });
	const thing = nearest.kind === "ready" ? nearest.thing : undefined;
	if (nearest.kind === "loading" || top.kind === "loading") return { kind: "loading" };
	// The Pi's own defaults are no project's.
	const ofPi = top.kind === "ready" && top.rows.some((row) => idOf(SessionDefaultsKind, row) === thing);
	if (thing === undefined || ofPi) return { kind: "none" };
	return { kind: "project", at: nearest.kind === "ready" ? placeOf(nearest.defaults) : undefined };
}

/** The machines the reader may use at `workspace`, the one Pi runs on first; `undefined` while loading. */
export function useUsableMachines(workspace: WorkspaceId) {
	const machines = useMachines(workspace);
	const devices = useThings(PI_WORKSPACE, { kind: ThisDevice });
	const device = devices.kind === "ready" ? devices.rows[0]?.thing : undefined;
	return useMemo(() => {
		if (machines.kind === "loading" || devices.kind === "loading") return undefined;
		if (machines.kind !== "ready") return [];
		const usable = machines.rows.filter(({ access }) => access === "use");
		return usable.sort((a, b) => Number(b.machine === device) - Number(a.machine === device));
	}, [machines, devices.kind, device]);
}

/** `bases` and the Pi Roam projects' folders on `machine` outside them, and what must be drawn to read those. */
export function useRoots(machine: MachineId, bases: readonly string[]) {
	const [projects, setProjects] = useState<ReadonlyMap<WorkspaceId, Place>>(new Map());
	const told = useCallback<Told>((project, at) => {
		setProjects((last) => {
			if (samePlace(last.get(project), at)) return last;
			const next = new Map(last);
			if (at === undefined) next.delete(project);
			else next.set(project, at);
			return next;
		});
	}, []);
	const roots = useMemo(() => {
		const here = [...projects.values()].filter((at) => at.machine === machine).map(({ folder }) => folder);
		const folders = [...new Set(here)].sort();
		return [
			...bases,
			...folders.filter(
				(folder) =>
					!bases.some((base) => isWithin(base, folder)) &&
					!folders.some((other) => other !== folder && isWithin(other, folder)),
			),
		];
	}, [bases, projects, machine]);
	return { roots, readers: <Projects onTold={told} /> };
}

type Told = (project: WorkspaceId, at: Place | undefined) => void;

function Projects({ onTold }: { readonly onTold: Told }) {
	const places = useHeld(RolePlaces, PROJECT_PLACES, LIST);
	if (places.kind !== "ready") return null;
	return places.held.data.list.rows.map(({ workspace }) => (
		<PlaceOf key={workspace} onTold={onTold} project={workspace} />
	));
}

function PlaceOf({ project, onTold }: { readonly project: WorkspaceId; readonly onTold: Told }) {
	const nearest = useNearestDefaults(project);
	// Its own defaults only: those from above name no folder of this project.
	const at = nearest.kind === "ready" && nearest.home === project ? placeOf(nearest.defaults) : undefined;
	const machine = at?.machine;
	const folder = at?.folder;
	useEffect(
		() => onTold(project, machine === undefined || folder === undefined ? undefined : { machine, folder }),
		[project, machine, folder, onTold],
	);
	useEffect(() => () => onTold(project, undefined), [project, onTold]);
	return null;
}

/** The folder `defaults` name, if any. */
function placeOf(defaults: SessionDefaults | undefined): Place | undefined {
	const location = defaults?.location;
	return location?.kind === "folder" ? location.location : undefined;
}
