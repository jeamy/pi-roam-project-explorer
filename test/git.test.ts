import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { NodeExecutionEnv } from "@earendil-works/pi-durable/env/node";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import * as git from "../git.ts";
import { deletedIn, gitStateOf, indexOf, parseDiff } from "../git-marks.ts";

const env = new NodeExecutionEnv({ cwd: tmpdir() });
const statusOf = (folder: string) => git.statusOf(env, folder, () => {}, context);
const diffOf = (repo: string, path: string) => git.diffOf(env, repo, path, context);

it("reads a repository's state and its files' changes", async () => {
	const top = await mkdtemp(join(tmpdir(), "explorer-"));
	const run = (...args: string[]) =>
		execFileSync("git", ["-C", top, "-c", "user.name=t", "-c", "user.email=t@t", ...args]);
	try {
		run("init", "-q", "-b", "main");
		assert.deepEqual((await statusOf(top))?.files, []);
		await mkdir(join(top, "src"));
		await writeFile(join(top, "src/a b.ts"), "one\n-- two\nthree\n");
		await writeFile(join(top, "src/old.ts"), "old\n");
		await writeFile(join(top, "src/same.ts"), "same\n");
		await writeFile(join(top, ".env"), "KEY=1\n");
		run("add", ".");
		run("commit", "-qm", "first");
		await writeFile(join(top, "src/a b.ts"), "one\nzwei\nthree\n");
		await writeFile(join(top, ".env"), "KEY=2\n");
		await rm(join(top, "src/old.ts"));
		await mkdir(join(top, "neu/tief"), { recursive: true });
		await writeFile(join(top, "neu/tief/ü.ts"), "new\n");

		const status = await statusOf(join(top, "src"));
		assert.ok(status);
		assert.equal(status.root, top);
		assert.equal(status.branch, "main");
		const repos = [indexOf(status)];
		const state = (path: string) => gitStateOf(join(top, path), repos);
		assert.equal(state("src/a b.ts"), "modified");
		assert.equal(state("src/old.ts"), "deleted");
		assert.equal(state("src/same.ts"), undefined);
		assert.equal(state("src"), "inside");
		assert.equal(state("neu"), "untracked");
		assert.equal(state("neu/tief/ü.ts"), "untracked");
		assert.equal(gitStateOf(top, repos), "inside");
		assert.deepEqual(deletedIn(join(top, "src"), repos), ["old.ts"]);

		const linesOf = async (path: string) => {
			const answer = await diffOf(top, path);
			assert.equal(answer.kind, "diff");
			return answer.kind === "diff" ? parseDiff(answer.diff) : [];
		};
		const [file] = await linesOf("src/a b.ts");
		assert.equal(file?.path, "src/a b.ts");
		assert.deepEqual(file?.lines.slice(1), [
			{ kind: "same", text: "one", old: 1, new: 1 },
			{ kind: "remove", text: "-- two", old: 2 },
			{ kind: "add", text: "zwei", new: 2 },
			{ kind: "same", text: "three", old: 3, new: 3 },
		]);
		assert.deepEqual((await linesOf("neu/tief/ü.ts"))[0]?.lines.at(-1), { kind: "add", text: "new", new: 1 });
		assert.deepEqual(await linesOf("src/same.ts"), []);
		assert.equal((await diffOf(top, ".env")).kind, "secret");
		await assert.rejects(diffOf(top, "../x"));
		await assert.rejects(
			git.statusOf(env, join(top, "src"), () => assert.fail("refused"), context),
			/refused/,
		);
		assert.deepEqual(
			(await linesOf("")).map(({ path }) => path),
			["src/a b.ts", "src/old.ts"],
		);
	} finally {
		await rm(top, { recursive: true });
	}
});

it("knows a folder in no repository", async () => {
	const top = await mkdtemp(join(tmpdir(), "explorer-"));
	try {
		assert.equal(await statusOf(top), null);
	} finally {
		await rm(top, { recursive: true });
	}
});
