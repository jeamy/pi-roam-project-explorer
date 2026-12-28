// A repository's state and its changes, read with git on the machine it is on. Read only: no lock is taken and no program a repository names
// (a diff tool, a file monitor) is run.

import { type Context, invalid } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import type { DiffText, GitState, GitStatus } from "./contract.ts";
import { isSecret, MAX_BYTES, must } from "./folders.ts";
import { messages } from "./messages.ts";

const MAX_DIFF = 700_000;
/** What is kept of a command's output: the rest of a huge one is dropped as it comes. */
const MAX_OUTPUT = 5_000_000;
const TIMEOUT_SECONDS = 30;
const DIFF = ["--no-ext-diff", "--no-textconv", "--no-color", "--src-prefix=a/", "--dst-prefix=b/"];

type Output = { readonly code: number; readonly stdout: string; readonly stderr: string };

/** Git in one folder of a machine; `run` answers whatever it exits with, `must` refuses all but 0. */
export function gitOn(env: ExecutionEnv, folder: string, context: Context) {
	const run = async (...args: string[]): Promise<Output> => {
		let stdout = "";
		let stderr = "";
		const options = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.quotePath=false"];
		const result = await env.exec(
			["git", ...options, ...args],
			{
				cwd: folder,
				env: { GIT_TERMINAL_PROMPT: "0", GIT_NO_LAZY_FETCH: "1", LC_ALL: "C.UTF-8" },
				timeout: TIMEOUT_SECONDS,
				onOutput: (text, _context, { stream }) => {
					if (stream === "stderr") stderr = (stderr + text).slice(0, 2_000);
					else if (stdout.length < MAX_OUTPUT) stdout += text;
				},
			},
			context,
		);
		return { code: must(result).exitCode, stdout, stderr };
	};
	const mustRun = async (...args: string[]): Promise<string> => {
		const { code, stdout, stderr } = await run(...args);
		if (code !== 0)
			throw invalid("args", `explorer: git ${args[0]}: ${stderr}`, {
				message: messages.message("failed", stderr.trim() || `git ${args[0]}: ${code}`),
			});
		return stdout;
	};
	return { run, must: mustRun };
}

/** The state of the repository `folder` is in; `null` in none. `check` refuses a repository's folder. */
export async function statusOf(
	env: ExecutionEnv,
	folder: string,
	check: (root: string) => void,
	context: Context,
): Promise<GitStatus | null> {
	const git = gitOn(env, folder, context);
	const found = await git.run("rev-parse", "--show-prefix");
	if (found.code !== 0) return null;
	const prefix = found.stdout.replace(/\n$/, "");
	const at = folder.replace(/\/+$/, "");
	// The repository's folder as `folder` spells it; through a link into one, as git does.
	const root = `${at}/`.endsWith(`/${prefix}`)
		? at.slice(0, at.length + 1 - prefix.length).replace(/\/+$/, "")
		: (await git.must("rev-parse", "--show-toplevel")).replace(/\n$/, "");
	check(root);
	return {
		root,
		...parseStatus(await gitOn(env, root, context).must("status", "--porcelain=v2", "--branch", "-z")),
	};
}

/** `git status --porcelain=v2 --branch -z` read. */
export function parseStatus(text: string): Omit<GitStatus, "root"> {
	let branch = "";
	let ahead = 0;
	let behind = 0;
	const files: { path: string; state: GitState }[] = [];
	const parts = text.split("\0");
	for (let index = 0; index < parts.length; index++) {
		const part = parts[index] ?? "";
		const fields = part.split(" ");
		const from = (count: number) => fields.slice(count).join(" ");
		switch (fields[0]) {
			case "#":
				if (fields[1] === "branch.head") branch = from(2);
				if (fields[1] === "branch.ab") {
					ahead = Math.abs(Number(fields[2]));
					behind = Math.abs(Number(fields[3]));
				}
				break;
			case "1":
				files.push({ path: from(8), state: stateOf(fields[1] ?? "") });
				break;
			case "2":
				files.push({ path: from(9), state: "renamed" });
				// The path it had follows as a part of its own.
				index++;
				break;
			case "u":
				files.push({ path: from(10), state: "conflict" });
				break;
			case "?":
				files.push({ path: from(1), state: "untracked" });
				break;
		}
	}
	return { branch, ahead, behind, files };
}

function stateOf(codes: string): GitState {
	if (codes.includes("D")) return "deleted";
	return codes.startsWith("A") ? "added" : "modified";
}

/** The changes since the last commit in the repository at `repo`: its file `path`'s, or all (`path` empty). */
export async function diffOf(env: ExecutionEnv, repo: string, path: string, context: Context): Promise<DiffText> {
	const git = gitOn(env, repo, context);
	/** The diff to the last commit, staged or not; in a repository without one, what is staged. */
	const sinceCommit = async (...paths: string[]) => {
		const { code } = await git.run("rev-parse", "--verify", "--quiet", "HEAD");
		return cut(await git.must("diff", ...DIFF, code === 0 ? "HEAD" : "--cached", "--", ...paths));
	};
	if (path === "") return sinceCommit(".", ":(exclude,glob)**/.env", ":(exclude,glob)**/.env.*");
	if (path.startsWith("/") || path.split("/").includes("..")) throw invalid("args", `explorer: ${path} is outside`);
	if (isSecret(path)) return { kind: "secret" };
	// A path is a name here, never a pattern.
	const literal = `:(literal)${path}`;
	const isNew = (await git.must("ls-files", "--others", "--exclude-standard", "--", literal)) !== "";
	if (!isNew) return sinceCommit(literal);
	const { kind, size } = must(await env.fileInfo(`${repo}/${path}`, context));
	if (kind !== "file") return cut("");
	if (size > MAX_BYTES) return { kind: "large" };
	// It answers 1 where the two differ.
	const { code, stdout, stderr } = await git.run("diff", ...DIFF, "--no-index", "--", "/dev/null", path);
	if (code > 1)
		throw invalid("args", `explorer: git diff: ${stderr}`, { message: messages.message("failed", stderr) });
	return cut(stdout);
}

function cut(diff: string): DiffText {
	return { kind: "diff", diff: diff.slice(0, MAX_DIFF), cut: diff.length > MAX_DIFF };
}
