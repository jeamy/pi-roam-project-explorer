// The machine a call names, as its caller reaches it where the explorer shows: Pi's own machine rule, read anew at
// each call. Use reaches all of it; Read only the place's folders there (a session's), every path after its links.

import type { Reference } from "@earendil-works/pi-roam/v1";
import { type Caller, type Ctx, forbidden, invalid, isFullPath, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { Things } from "@earendil-works/pi-roam/v1/server";
import { type MachineHost, type MachineKeep, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { inFolders, outsideFolders, placeReachNow, reachablePath } from "@earendil-works/pi-roam/v1/server/files";
import { messages } from "./messages.ts";

export type Reached = {
	readonly host: MachineHost;
	/** `path` as the caller may read it; refused where they may not. */
	readonly place: (path: string) => Promise<string>;
	/** Refuses a folder the caller does not reach (a repository around one they do). */
	readonly check: (folder: string) => void;
	/** Whether the caller reaches the whole machine. */
	readonly whole: boolean;
};

export async function reached(
	things: Reference<typeof Things>,
	keep: MachineKeep,
	{ workspace, machine }: { readonly workspace: WorkspaceId; readonly machine: MachineId },
	caller: Caller,
	ctx: Ctx,
): Promise<Reached> {
	const reach = await placeReachNow(things, { workspace, machine }, caller, ctx);
	if (reach.kind === "none") throw forbidden(reach.denial.text, { message: reach.denial.message });
	let host: MachineHost | undefined;
	try {
		host = await reachMachine(things, keep, workspace, machine, ctx);
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		throw unreachable(machine, String(error));
	}
	if (host === undefined) throw unreachable(machine, "no such machine");
	const at = host;
	return {
		host: at,
		whole: reach.kind === "use",
		place: async (path) => {
			if (!isFullPath(path)) throw invalid("args", `explorer: ${path} is no full path`);
			return reach.kind === "use" ? path : reachablePath(at, reach, workspace, path, ctx);
		},
		check: (folder) => {
			if (reach.kind === "read" && !inFolders(reach.folders, folder)) throw outsideFolders(folder);
		},
	};
}

function unreachable(machine: MachineId, why: string) {
	return invalid("args", `explorer: machine ${machine} can't be reached: ${why}`, {
		message: messages.message("unreachable"),
	});
}
