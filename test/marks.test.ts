import assert from "node:assert/strict";
import { it } from "node:test";
import { markOfFolder, statusOfPlace } from "../marks.ts";

it("marks a folder active before open, for sessions in it or below it", () => {
	const open = { folder: "/p/app", working: false };
	const active = { folder: "/p/app/src", working: true };
	assert.equal(markOfFolder("/p/app", [open]), "open");
	assert.equal(markOfFolder("/p/app/", [open, active]), "active");
	assert.equal(markOfFolder("/p/app/src", [open]), undefined, "a session above is not in it");
	assert.equal(markOfFolder("/p/ap", [open, active]), undefined, "a shared prefix is no parent");
	assert.equal(markOfFolder("/p/other", [open, active]), undefined);
});

it("gives a place the state and the newest activity of the sessions at any level below it", () => {
	const at = (attention: string, touchedAt: number, ...path: string[]) => ({
		path: path.map((workspace) => ({ workspace })),
		activity: { attention, touchedAt },
	});
	const idle = at("none", 5, "pi", "p1", "s1");
	const working = at("working", 3, "pi", "p1", "p2", "s2");
	const failed = at("failed", 9, "pi", "p1", "s3");
	assert.deepEqual(statusOfPlace("p1", [idle]), { state: "done", at: 5 });
	assert.deepEqual(statusOfPlace("p1", [idle, working, failed]), { state: "working", at: 9 });
	assert.deepEqual(statusOfPlace("p2", [idle, working]), { state: "working", at: 3 });
	assert.deepEqual(statusOfPlace("p1", [idle, failed]), { state: "attention", at: 9 });
	assert.deepEqual(statusOfPlace("p2", [idle]), { state: "none", at: 0 });
});
