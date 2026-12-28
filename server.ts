import { type Ctx, defineFacet } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import { readConfig } from "./config.ts";
import { ExplorerKind } from "./contract.ts";
import { basesOf, listFolder, readText } from "./folders.ts";
import { diffOf, statusOf } from "./git.ts";
import { reached } from "./machine.ts";
import { readOthers } from "./read-pi.ts";

export default defineFacet((host) =>
	thingServer(host, ExplorerKind, {
		implement: ({ workspace, caller, self }) => {
			const things = self.get(Things, {});
			const keep = self.registry(MachineConnections);
			const on = (machine: MachineId, ctx: Ctx) => reached(things, keep.value, { workspace, machine }, caller, ctx);
			return {
				bases: async (machine, ctx) => {
					const { host, whole } = await on(machine, ctx);
					return whole ? basesOf(host.env, host.home, (await readConfig()).folders, ctx) : [];
				},
				list: async ({ machine, path }, ctx) => {
					const { host, place } = await on(machine, ctx);
					return JSON.stringify(await listFolder(host.env, await place(path), ctx));
				},
				file: async ({ machine, path }, ctx) => {
					const { host, place } = await on(machine, ctx);
					return JSON.stringify(await readText(host.env, await place(path), ctx));
				},
				status: async ({ machine, path }, ctx) => {
					const { host, place, check } = await on(machine, ctx);
					return JSON.stringify(await statusOf(host.env, await place(path), check, ctx));
				},
				diff: async ({ machine, repo, path }, ctx) => {
					const { host, place } = await on(machine, ctx);
					return JSON.stringify(await diffOf(host.env, await place(repo), path, ctx));
				},
				others: async () => JSON.stringify(await readOthers()),
			};
		},
	}),
);
