// Who reads a machine through the explorer: the machine's own rule for each caller, not the explorer's tick alone.
import assert from "node:assert/strict";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { NodeExecutionEnv } from "@earendil-works/pi-durable/env/node";
import { BACKGROUND_CONTEXT as context, defineFacet } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { type MachineHost, MachineHosts } from "@earendil-works/pi-roam/v1/server/environments";
import { builtInPlugin, kindServer, pluginFacet } from "@earendil-works/pi-roam/v1/testing";
import { ExplorerKind } from "../contract.ts";
import { projectExplorerPlugin } from "../plugin.ts";
import explorerServer from "../server.ts";

/** The test's machine: This device's own connector needs a whole server. */
const machines = defineFacet((_host, self) => {
	const host = {
		env: new NodeExecutionEnv({ cwd: tmpdir() }),
		home: tmpdir(),
		uploads: join(tmpdir(), "no-uploads"),
	} as unknown as MachineHost;
	self.contribute(MachineHosts, {
		kind: ThisDevice.name,
		connect: async () => ({ host, close: () => {} }),
	});
});

const ROOT = fileURLToPath(new URL("../", import.meta.url));

it("reads a machine for those with Use on it, and refuses one with the explorer alone", async () => {
	const folder = await realpath(await mkdtemp(join(tmpdir(), "explorer-")));
	const beside = await Promise.all(
		["environments", "files"].map((name) => pluginFacet(builtInPlugin(name), "server", context)),
	);
	const k = await kindServer(
		{ name: projectExplorerPlugin.name, root: ROOT, server: explorerServer },
		ExplorerKind,
		context,
		[{ name: "a.machines", facet: machines } as never, ...beside],
	);
	try {
		await writeFile(join(folder, "a.txt"), "hello");
		const explorer = await k.thingIn(k.pi);
		const here = await k.things.placesIn(k.pi, context);
		const rows = await Promise.all(here.map(({ thing }) => k.things.thing(thing, context)));
		const device = rows.find((row) => row?.kind === ThisDevice.name);
		assert.ok(device);
		const machine = device.thing as MachineId;
		const at = { machine, path: folder };

		const editor = await k.person("Ed");
		await k.holding(editor, k.pi, explorer, async (ref, ctx) => {
			assert.deepEqual(JSON.parse(await ref.list!(at, ctx)).entries, [{ name: "a.txt", dir: false }]);
			assert.equal(JSON.parse(await ref.file!({ machine, path: join(folder, "a.txt") }, ctx)).text, "hello");
			assert.equal(JSON.parse(await ref.status!(at, ctx)), null);
			await assert.rejects(ref.list!({ machine, path: "relative" }, ctx));
			await assert.rejects(ref.list!({ machine: explorer as never, path: folder }, ctx));
		});

		// A viewer of the place who was given Update on the explorer.
		const viewer = await k.person("Vi");
		await k.role(k.pi, k.pi, { kind: "person", person: viewer.person }, "viewer");
		await k.role(k.pi, explorer, { kind: "person", person: viewer.person }, "participant");
		await k.holding(viewer, k.pi, explorer, async (ref, ctx) => {
			assert.deepEqual(await ref.bases!(machine, ctx), []);
			await assert.rejects(ref.list!(at, ctx), /outside/);
			await assert.rejects(ref.file!({ machine, path: join(folder, "a.txt") }, ctx), /outside/);
			await assert.rejects(ref.status!(at, ctx), /outside/);
			await assert.rejects(ref.diff!({ machine, repo: folder, path: "" }, ctx), /outside/);
		});
	} finally {
		await k.close();
		await rm(folder, { recursive: true });
	}
});
