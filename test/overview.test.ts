// What the overview makes of the places it reads: each session at its own project, the states, the order, the search.
import assert from "node:assert/strict";
import { it } from "node:test";
import { type PlaceRow, projectsOf, shownOf } from "../overview.ts";

const at = (...names: string[]) => names.map((name) => ({ workspace: name, name }));
const project = (...path: string[]): PlaceRow => ({
	workspace: path.at(-1)!,
	name: path.at(-1)!,
	path: at("pi", ...path),
});
const session = (attention: string, touchedAt: number, ...path: string[]): PlaceRow => ({
	...project(...path),
	activity: { attention, touchedAt },
});
const PROJECTS = [
	project("host"),
	project("host", "group"),
	project("host", "group", "app"),
	project("host", "quiet"),
	project("host", "old"),
	project("host", "broken"),
];
const SESSIONS = [
	session("none", 50, "host", "group", "app", "fix login"),
	session("working", 40, "host", "group", "app", "deploy"),
	session("failed", 70, "host", "broken", "s3"),
	session("none", 10, "loose"),
];
const ARCHIVED = [{ workspace: "s9", name: "done long ago", parent: "old", archivedAt: 5 }];
const all = projectsOf(PROJECTS, SESSIONS, ARCHIVED);

it("counts a session for the project right above it, and leaves out groups without one", () => {
	assert.deepEqual(
		all.map(({ id, state, at, where }) => [id, state, at, where.join("/")]),
		[
			["app", "working", 50, "host/group"],
			["quiet", "none", 0, "host"],
			["old", "done", 5, "host"],
			["broken", "attention", 70, "host"],
			["", "done", 10, ""],
		],
	);
	assert.deepEqual(
		all[0]?.sessions.map(({ name }) => name),
		["fix login", "deploy"],
		"the newest first",
	);
});

it("puts live sessions before archived ones, whenever those were archived", () => {
	const [app] = projectsOf(
		[project("p")],
		[session("none", 1, "p", "live")],
		[{ workspace: "x", name: "x", parent: "p", archivedAt: 99 }],
	);
	assert.deepEqual(
		app?.sessions.map(({ id }) => id),
		["live", "x"],
	);
	assert.equal(app?.at, 1);
});

it("sorts by activity or name and finds by project, place and session", () => {
	const ids = (search: string, order: "activity" | "name") => shownOf(all, search, order).map(({ id }) => id);
	assert.deepEqual(ids("", "activity"), ["broken", "app", "", "old", "quiet"]);
	assert.deepEqual(ids("", "name"), ["", "app", "broken", "old", "quiet"]);
	assert.deepEqual(ids("LOGIN group", "name"), ["app"]);
	assert.deepEqual(ids("long ago", "name"), ["old"]);
});
