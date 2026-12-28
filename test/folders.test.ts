import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { NodeExecutionEnv } from "@earendil-works/pi-durable/env/node";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { basesOf, listFolder, readText } from "../folders.ts";

const env = new NodeExecutionEnv({ cwd: tmpdir() });

it("lists a folder's own entries, folders first, and reads text files only", async () => {
	const top = await mkdtemp(join(tmpdir(), "explorer-"));
	try {
		await mkdir(join(top, "z/deep"), { recursive: true });
		await mkdir(join(top, ".git"));
		await writeFile(join(top, "a.txt"), "hello");
		await writeFile(join(top, ".env"), "KEY=1");
		await writeFile(join(top, "b.bin"), new Uint8Array([1, 0, 2]));
		await symlink(join(top, "gone"), join(top, "broken"));
		const { repo, entries } = await listFolder(env, top, context);
		assert.equal(repo, true);
		assert.deepEqual(entries[0], { name: "z", dir: true });
		assert.deepEqual(entries.map(({ name }) => name).sort(), [".env", "a.txt", "b.bin", "broken", "z"]);
		assert.deepEqual(await readText(env, join(top, "a.txt"), context), { kind: "text", text: "hello" });
		assert.deepEqual(await readText(env, join(top, "b.bin"), context), { kind: "binary" });
		assert.deepEqual(await readText(env, join(top, ".env"), context), { kind: "secret" });
	} finally {
		await rm(top, { recursive: true });
	}
});

it("starts where projects are on a machine, each folder once, else at its home", async () => {
	const home = await realpath(await mkdtemp(join(tmpdir(), "explorer-")));
	try {
		const own = async (more: readonly string[] = []) =>
			(await basesOf(env, home, more, context)).filter((path) => path.startsWith(home));
		await mkdir(join(home, "disk"));
		assert.deepEqual(await own(), [home]);
		await symlink(join(home, "disk"), join(home, "programme"));
		await symlink(join(home, "disk"), join(home, "programming"));
		assert.deepEqual(await own(), [join(home, "disk")]);
		await mkdir(join(home, "work"));
		assert.deepEqual(await own(["~/work", "~/gone"]), [join(home, "work"), join(home, "disk")]);
	} finally {
		await rm(home, { recursive: true });
	}
});
