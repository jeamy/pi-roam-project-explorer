// The overview on page stand-ins: the list with every state, its filter, search and folds, and the view over the
// places it reads (whose stand-in carries no activity).
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { pageStandIns, standIn } from "@earendil-works/pi-roam/v1/testing/page";
import { PageView, usePageView } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { ExplorerKind, ExplorerView } from "../contract.ts";
import type { Others } from "../other-pis.ts";
import type { ProjectInfo, SessionInfo, State } from "../overview.ts";
import { ProjectList } from "../overview.tsx";
import explorerWeb from "../web.tsx";

const pi = ids.workspace("pi");
const explorer = ids.thing("e1", ExplorerKind);
const HOUR = 3_600_000;

const session = (name: string, state: SessionInfo["state"], hours: number, archived = false): SessionInfo => ({
	...{ id: ids.workspace(name), name, state, at: Date.now() - hours * HOUR, archived },
});
const project = (name: string, state: State, sessions: readonly SessionInfo[]): ProjectInfo => ({
	...{ id: ids.workspace(name), name, where: ["desk"], state, at: sessions[0]?.at ?? 0, sessions },
});
const PROJECTS = [
	project("shop", "working", [
		session("deploy", "working", 0),
		session("s2", "done", 1),
		session("s3", "done", 2),
		session("s4", "done", 3),
	]),
	project("broken", "attention", [session("migrate", "attention", 5)]),
	project("blog", "done", [session("old post", "done", 50, true)]),
	project("quiet", "none", []),
];

/** What the stand-in answers of the other Pis. */
let others: Others = { here: "", others: [] };

function open(Shown: () => React.ReactNode, ticks: readonly string[] = ["read"]) {
	return pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				role: "admin",
				things: [{ thing: explorer, kind: ExplorerKind.name, name: "Projects", ticks: [...ticks] as never }],
				children: [
					{
						workspace: ids.workspace("p1"),
						kind: Project.name,
						name: "Phi",
						children: [{ workspace: ids.workspace("s1"), kind: SessionWorkspace.name, name: "Fix it" }],
					},
					{ workspace: ids.workspace("p2"), kind: Project.name, name: "Asleep" },
				] as never,
			},
			serve: [
				standIn(
					ExplorerKind,
					() =>
						({
							others: async () => JSON.stringify(others),
							bases: async () => [],
							list: async () => "",
							file: async () => "",
							status: async () => "null",
							diff: async () => "",
						}) as never,
				),
			],
			builtIns: ["things", "transcript", "mentions", "preferences", "layout", "commands", "sessions", "coding"],
			facets: [{ name: "jeamy.project-explorer", facet: explorerWeb }],
			address: `/w/${pi}/t/${explorer}?view=${ExplorerView}`,
		},
		context,
	).then((page) => {
		page.render(<Shown />);
		return page;
	});
}

it("shows the projects by state, filters, searches and folds", async () => {
	const page = await open(() => <ProjectList projects={PROJECTS} />);
	try {
		const { screen, user } = page;
		const names = () =>
			[...document.querySelectorAll("[data-project]")].map((each) => each.getAttribute("data-project"));
		await screen.findByRole("link", { name: "shop" });
		assert.deepEqual(names(), ["shop", "broken", "blog"], "those without a session are folded in");
		await user.click(screen.getByRole("button", { name: /No session \(1\)/ }));
		assert.deepEqual(names(), ["shop", "broken", "blog", "quiet"]);
		assert.equal(screen.queryByText("s4"), null);
		await user.click(screen.getByRole("button", { name: "1 more" }));
		await screen.findByRole("link", { name: "s4" });
		await user.click(screen.getByRole("button", { name: "1 archived" }));
		assert.equal((await screen.findByText("old post")).tagName, "SPAN", "an archived session opens nowhere");
		await user.click(screen.getByRole("button", { name: /^1\s*Needs you$/ }));
		assert.deepEqual(names(), ["broken"]);
		await user.click(screen.getByRole("button", { name: /^1\s*Needs you$/ }));
		await user.type(screen.getByRole("searchbox"), "qui");
		assert.deepEqual(names(), ["quiet"], "a search looks into the fold too");
		assert.deepEqual(page.errors, []);
	} finally {
		await page.close(context);
	}
});

it("opens on the overview, for a reader without write access too", async () => {
	const page = await open(() => <PageView current page={usePageView()} />);
	try {
		const link = await page.screen.findByRole("link", { name: "Phi" });
		assert.match(link.getAttribute("href") ?? "", new RegExp(ids.workspace("p1")));
		await page.screen.findByRole("link", { name: "Fix it" });
		await page.screen.findByRole("button", { name: /No session \(1\)/ });
		assert.deepEqual(page.errors, []);
	} finally {
		await page.close(context);
	}
});

it("shows the other Pi's sessions beside its own, chooses a Pi, and opens them there", async () => {
	const place = (id: string, kind: string, parent: string, attention = "none") => ({
		...{ id, kind, name: id, parent, touchedAt: Date.now(), attention, archivedAt: 0, archived: false },
	});
	others = {
		here: "desk",
		others: [
			{
				...{ name: "laptop", url: "https://laptop.example", error: "" },
				places: [
					place("top", "pi.things.pi", ""),
					place("garden", "pi.coding.project", "top"),
					place("neue features", "pi.sessions.session", "garden", "working"),
				],
			},
		],
	};
	const page = await open(() => <PageView current page={usePageView()} />, ["read", "write"]);
	try {
		const { screen, user } = page;
		const link = await screen.findByRole("link", { name: /neue features/ });
		assert.equal(link.getAttribute("href"), "https://laptop.example/w/top/neue features");
		// The same tab at each press: the Pi's own name, and no `rel` that hides it from the browser.
		assert.equal(link.getAttribute("target"), "pi laptop.example");
		assert.equal(link.getAttribute("rel"), null);
		await screen.findByRole("link", { name: "Phi" });
		await user.click(screen.getByRole("button", { name: "laptop" }));
		assert.equal(screen.queryByRole("link", { name: "Phi" }), null);
		await user.click(screen.getByRole("button", { name: "desk" }));
		await screen.findByRole("link", { name: "Phi" });
		assert.equal(screen.queryByRole("link", { name: /neue features/ }), null);
		assert.deepEqual(page.errors, []);
	} finally {
		await page.close(context);
	}
});

it("shows the place another Pi's overview asks for, and answers only those", async () => {
	// The overview shown once tells which Pis may ask.
	others = { here: "desk", others: [{ name: "laptop", url: "https://laptop.example", error: "", places: [] }] };
	const page = await open(() => <PageView current page={usePageView()} />, ["read", "write"]);
	try {
		await page.screen.findByRole("button", { name: "laptop" });
		const answers: unknown[] = [];
		const ask = (origin: string) =>
			window.dispatchEvent(
				Object.assign(new window.Event("message"), {
					data: { type: "jeamy.project-explorer.open", id: ids.workspace("p1") },
					origin,
					source: { postMessage: (data: unknown) => answers.push(data) },
				}),
			);
		ask("https://evil.example");
		assert.deepEqual(answers, []);
		assert.match(location.pathname, /\/t\//);
		// The address read is kept a moment later than it shows.
		await waitFor(() => {
			ask("https://laptop.example");
			assert.deepEqual(answers[0], { type: "jeamy.project-explorer.opened", id: ids.workspace("p1") });
		});
		await waitFor(() => assert.match(location.pathname, /p1$/));
	} finally {
		await page.close(context);
	}
});
