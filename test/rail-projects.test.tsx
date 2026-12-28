// The projects' rows in the coding app's own rail on page stand-ins: a project with a session is marked, one without
// is not. The stand-in's `RolePlaces` carries no activity, so the other states are
// `marks.test.ts`'s.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import { CodingRailRows, type RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { waitFor } from "@testing-library/dom";
import explorerWeb from "../web.tsx";

const pi = ids.workspace("pi");
const busy = ids.workspace("p1");
const empty = ids.workspace("p2");

/** A project's icon and mark as the rail takes them: from the registry. */
function Rows() {
	const look = useRegistry(CodingRailRows)?.get(Project.name);
	const Icon = look?.icon;
	const Mark = look?.mark;
	if (Icon === undefined || Mark === undefined) return null;
	return [busy, empty].map((workspace) => {
		const row = { kind: "workspace", workspace } as RailRow;
		return (
			<div data-testid={workspace} key={workspace}>
				<Icon row={row} />
				<Mark row={row} />
			</div>
		);
	});
}

it("marks a project with a session in the rail, and none without", async () => {
	const project = (workspace: typeof busy, children: readonly object[]) =>
		({ workspace, kind: Project.name, name: workspace, children }) as never;
	const page = await pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				role: "admin",
				children: [
					project(busy, [{ workspace: ids.workspace("s1"), kind: SessionWorkspace.name, name: "Fix it" }]),
					project(empty, []),
				],
			},
			builtIns: ["things", "transcript", "mentions", "preferences", "layout", "commands", "sessions", "coding"],
			facets: [{ name: "jeamy.project-explorer", facet: explorerWeb }],
			address: `/w/${pi}`,
		},
		context,
	);
	try {
		page.render(<Rows />);
		const marks = (id: string) =>
			[...page.screen.getByTestId(id).querySelectorAll("[data-project-mark]")].map((each) =>
				each.getAttribute("data-project-mark"),
			);
		await waitFor(() => assert.deepEqual(marks(busy), ["done", "done"]));
		assert.deepEqual(marks(empty), ["none"], "the folder is dimmed, no dot");
		assert.deepEqual(page.errors, []);
	} finally {
		await page.close(context);
	}
});
