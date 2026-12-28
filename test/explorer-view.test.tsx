// The explorer's view on page stand-ins: where it starts, folders opening in place, a file's text, a refusal shown,
// and the folder a session works in marked. The stand-in's `RolePlaces` carries no activity, so the red mark (an agent at
// work) is `marks.test.ts`'s.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, invalid, ordered } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { MachineRow, Machines, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import {
	AgentKind,
	ConversationInfo,
	ConversationSetting,
	ROOT_MAIN,
	SessionDefaultsKind,
	SessionWorkspace,
	SubagentRow,
} from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	type PageStandIns,
	pageStandIns,
	standIn,
	standInRows,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { PageView, usePageView } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { type Entry, ExplorerKind, ExplorerView } from "../contract.ts";
import explorerWeb from "../web.tsx";

const BASE = "/work";
const pi = ids.workspace("pi");
const explorer = ids.thing("e1", ExplorerKind);
const device = ids.thing("d1", ThisDevice);
/** A second machine, of any kind: the page knows it by its row. */
const far = ids.thing("d2", ThisDevice);
const session = ids.workspace("s1");
const agent = ids.thing("a1", AgentKind);
const roamExplorer = ids.thing("e2", ExplorerKind);
/** The text the file's diff adds: a test changes it, as someone at work on the file would. */
let edit = "int b;";
const diffFor = (path: string) =>
	path === "old.cpp"
		? "diff --git a/old.cpp b/old.cpp\n--- a/old.cpp\n+++ /dev/null\n@@ -1 +0,0 @@\n-gone\n"
		: `diff --git a/main.cpp b/main.cpp\n--- a/main.cpp\n+++ b/main.cpp\n@@ -1 +1 @@\n-int a;\n+${edit}\n`;
/** The stand-in's folders. */
const FOLDERS: { readonly [path: string]: readonly Entry[] } = {
	[BASE]: [
		{ name: "app", dir: true },
		{ name: "other", dir: true },
	],
	[`${BASE}/app`]: [
		{ name: "src", dir: true },
		{ name: "main.cpp", dir: false },
	],
	"/far/projects": [{ name: "remote.txt", dir: false }],
	"/away/far-away": [{ name: "far.txt", dir: false }],
};

const BY_KEY = { key: ["conversation"], order: ["conversation"] } as const;

function Page() {
	return <PageView current page={usePageView()} />;
}

const roam = ids.workspace("p1");
const defaults = ids.thing("sd1", SessionDefaultsKind);
let page: PageStandIns;
async function opened(at: string, projectOn: string = device) {
	const start = standInValue({
		model: null,
		location: { kind: "folder", location: { machine: projectOn, folder: "/away/far-away" } },
		shared: true,
		opensWith: null,
	} as never);
	const _list = standInValue("[]");
	const main = standInValue(ROOT_MAIN);
	const model = standInValue(null);
	const settings = standInRows("settings", ordered(ConversationSetting, BY_KEY), []);
	const conversations = standInRows("conversations", ordered(ConversationInfo, BY_KEY), []);
	const subagents = standInRows("subagents", ordered(SubagentRow, BY_KEY), []);
	const machine = (id: string, name: string, access: "use" | "read") =>
		({ machine: id, name, sortName: name, access, agentsWork: true, status: "ready" }) as never;
	const machines = standInRows("machines", ordered(MachineRow, { key: ["machine"], order: ["sortName", "machine"] }), [
		machine(far, "a far one", "use"),
		machine(device, "This device", "use"),
		machine("d3", "only seen", "read"),
	]);
	const location = standInValue({ machine: device, folder: `${BASE}/app/src` } as never);
	page = await pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				role: "admin",
				things: [
					{ thing: explorer, kind: ExplorerKind.name, name: "Explorer", ticks: ["read", "write"] },
					{
						thing: ids.thing("sd0", SessionDefaultsKind),
						kind: SessionDefaultsKind.name,
						name: "Defaults",
						ticks: ["read"],
					},
					{ thing: device, kind: ThisDevice.name, name: "This device", ticks: ["use"] },
				],
				children: [
					{
						workspace: roam,
						kind: Project.name,
						name: "Phi",
						things: [
							{ thing: defaults, kind: SessionDefaultsKind.name, name: "Defaults", ticks: ["read"] },
							{ thing: roamExplorer, kind: ExplorerKind.name, name: "Explorer", ticks: ["read", "write"] },
						],
					},
					{
						workspace: session,
						kind: SessionWorkspace.name,
						name: "Fix it",
						things: [{ thing: agent, kind: AgentKind.name, name: "Agent", ticks: ["read"] }],
					},
				],
			},
			serve: [
				machines,
				{
					serve: (host) =>
						host.serve(
							Machines,
							(_params, _principal, _admitted, self) => ({
								machines: machines.list(self, "machines").value,
							}),
							{ admit: () => constant(allow({})) } as never,
						),
				},
				settings,
				conversations,
				subagents,
				standIn(ExplorerKind, () => ({
					others: async () => JSON.stringify({ here: "", others: [] }),
					bases: async (machine: string) => (machine === far ? ["/far/projects"] : [BASE]),
					list: async ({ path }: { path: string }) => {
						const entries = FOLDERS[path];
						if (entries === undefined) throw invalid("args", "explorer: refused");
						return JSON.stringify({ repo: path === `${BASE}/app`, entries, more: 0 });
					},
					file: async ({ path }: { path: string }) => JSON.stringify({ kind: "text", text: `text of ${path}` }),
					status: async ({ path }: { path: string }) =>
						JSON.stringify(
							path === `${BASE}/app`
								? {
										root: path,
										branch: "main",
										ahead: 2,
										behind: 0,
										files: [
											{ path: "main.cpp", state: "modified" },
											{ path: "old.cpp", state: "deleted" },
											{ path: "src/new/", state: "untracked" },
										],
									}
								: null,
						),
					diff: async ({ path }: { path: string }) =>
						JSON.stringify({ kind: "diff", cut: false, diff: diffFor(path) }),
				})) as never,
				standIn(SessionDefaultsKind, ({ self }) => ({ defaults: () => start.watch(self) }) as never),
				standIn(
					AgentKind,
					({ self }) =>
						({
							location: location.watch(self),
							main: main.watch(self),
							settings: settings.list(self, "settings").value,
							model: model.watch(self),
							conversations: conversations.list(self, "conversations").value,
							subagents: subagents.list(self, "subagents").value,
							archivedSubagents: subagents.list(self, "archivedSubagents").value,
						}) as never,
				),
			],
			builtIns: ["things", "transcript", "mentions", "preferences"],
			facets: [{ name: "jeamy.project-explorer", facet: explorerWeb }],
			address: `${at}?view=${ExplorerView}`,
		},
		context,
	);
	page.render(<Page />);
	await page.user.click(await page.screen.findByRole("tab", { name: "Files" }));
}
afterEach(() => page.close(context));

const row = (name: RegExp) => page.screen.findByRole("button", { name });
const absent = (name: RegExp) => assert.equal(page.screen.queryByRole("button", { name }), null);

it("starts at the base and the projects outside it, opens folders in place and marks them", async () => {
	await opened(`/w/${pi}/t/${explorer}`);
	const app = await row(/^app/);
	await row(/^far-away/);
	absent(/src/);
	await waitFor(() => assert.equal(app.getAttribute("data-folder-mark"), "open"));
	assert.equal((await row(/^other/)).getAttribute("data-folder-mark"), null);
	await page.user.click(app);
	assert.equal((await row(/^src/)).getAttribute("data-folder-mark"), "open");
	await row(/^other/);
	await page.user.click(await row(/^main/));
	await page.user.click(await row(/^File$/));
	const code = await waitFor(() => {
		const found = document.querySelector("[data-language]");
		assert.ok(found);
		return found;
	});
	assert.equal(code.getAttribute("data-language"), "cpp");
	assert.equal(code.textContent?.trimEnd(), `text of ${BASE}/app/main.cpp`);
	await page.user.click(app);
	await waitFor(() => absent(/^src/));
});

it("shows only the project's folder in a project", async () => {
	await opened(`/w/${pi}/${roam}/t/${roamExplorer}`);
	await row(/^far\.txt/);
	absent(/^programming/);
	absent(/^app/);
	assert.equal(page.screen.getAllByRole("button", { expanded: true }).length, 1);
});

it("shows why a folder did not open", async () => {
	await opened(`/w/${pi}/t/${explorer}`);
	await page.user.click(await row(/^other/));
	await waitFor(() => assert.ok(document.querySelector("[data-error-line]") !== null));
});

it("marks changed files, shows a file's changes, and Refresh reads them again", async () => {
	edit = "int b;";
	await opened(`/w/${pi}/t/${explorer}`);
	await page.user.click(await row(/^app/));
	await row(/^app.*main\s*↑2.*Changes inside/);
	await row(/^src.*Changes inside/);
	await page.user.click(await row(/^main\.cpp.*Modified/));
	const added = () => document.querySelector('[data-diff="add"]')?.textContent;
	await waitFor(() => assert.match(added() ?? "", /int b;$/));
	edit = "int c;";
	await page.user.click(await row(/^Refresh$/));
	await waitFor(() => assert.match(added() ?? "", /int c;$/));
	assert.ok(document.querySelector("[data-read-at]"));
	await page.user.click(await row(/^old\.cpp.*Deleted/));
	await waitFor(() => assert.match(document.querySelector('[data-diff="remove"]')?.textContent ?? "", /gone$/));
});

it("offers the machines the reader may use, and shows the picked one's projects", async () => {
	await opened(`/w/${pi}/t/${explorer}`, far);
	await row(/^app/);
	absent(/^only seen/);
	absent(/^far-away/);
	await page.user.click(await row(/^a far one/));
	await row(/^remote\.txt/);
	await row(/^far-away/);
	absent(/^app/);
});

it("shows a project's folder on the machine the project is on", async () => {
	await opened(`/w/${pi}/${roam}/t/${roamExplorer}`, far);
	await row(/^far\.txt/);
	absent(/^This device/);
});
