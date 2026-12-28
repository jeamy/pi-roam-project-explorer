// The explorer on the page: a folder tree on the left, each folder read as it opens, and on the right the file chosen,
// its changes, or a repository's. Folders sessions work in are marked (`marks.ts`), and files by their state in git
// (`git-marks.ts`).

import { defineFacet, Translations, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
	ChevronRightIcon,
	CodeText,
	DescriptionIcon,
	ErrorLine,
	ExpandMoreIcon,
	FolderIcon,
	FolderOpenIcon,
	pageHold,
	type ThingViewProps,
	thingPage,
	useAction,
	useLinks,
	useMessages,
	usePageSlot,
	useWarmCodeColors,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailRows } from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { type DiffText, ExplorerKind, ExplorerView, type FileText, type GitStatus, type Listing } from "./contract.ts";
import { DiffView } from "./diff-view.tsx";
import styles from "./explorer.module.css";
import { useFolderSessions } from "./folder-sessions.tsx";
import { deletedIn, type GitIndex, gitStateOf, indexOf, repoOf } from "./git-marks.ts";
import { languageOf } from "./language.ts";
import { markOfFolder, type SessionAt } from "./marks.ts";
import { messages } from "./messages.ts";
import { Overview } from "./overview.tsx";
import { PeerPis } from "./peer-pis.ts";
import { answerTabs } from "./pi-tabs.ts";
import { PROJECT_ROWS } from "./rail-projects.tsx";
import { useProject, useRoots, useUsableMachines } from "./roots.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, ExplorerKind, {
		title: messages.message("kindTitle"),
		icon: FolderIcon,
		views: [{ id: ExplorerView, title: messages.message("view"), area: "main", component: Screen, read: [] }],
	});
	pageHold(self, AnswerTabs);
	self.contribute(CodingRailRows, [PROJECT_ROWS]);
	self.contribute(Translations, messages.translations);
});

/** On every page: another Pi's overview may ask this tab to show a place. */
function AnswerTabs() {
	const links = useLinks();
	const [peers] = usePageSlot(PeerPis);
	const origins = useEffectEvent(() => peers);
	const open = useEffectEvent((id: string) => {
		links.open({ kind: "workspace", workspace: id as WorkspaceId });
	});
	useEffect(
		() =>
			answerTabs(
				() => origins(),
				(id) => open(id),
			),
		[],
	);
	return null;
}

/** How often the open folders are read again while the page shows. */
const EVERY_MS = 30_000;

type Props = ThingViewProps<typeof ExplorerKind, []>;
type Held = Props["held"];

/** The overview first; the files are read only once their tab is chosen. */
function Screen(props: Props) {
	const { t } = useMessages(messages);
	const [tab, setTab] = useState<"overview" | "files">("overview");
	return (
		<div className={styles.screen}>
			<div className={styles.tabs} role="tablist">
				{(["overview", "files"] as const).map((each) => (
					<button aria-selected={tab === each} key={each} onClick={() => setTab(each)} role="tab" type="button">
						{t(each)}
					</button>
				))}
			</div>
			<div className={styles.content} role="tabpanel">
				{tab === "overview" ? <Overview readOthers={props.held.can.write?.others} /> : <Files {...props} />}
			</div>
		</div>
	);
}

function Files({ held, workspace }: Props) {
	const { t } = useMessages(messages);
	const project = useProject(workspace);
	if (held.can.write === undefined) return <p className={styles.note}>{t("noAccess")}</p>;
	if (project.kind === "loading") return null;
	if (project.kind === "none") return <Machines held={held} workspace={workspace} />;
	if (project.at === undefined) return <p className={styles.note}>{t("noFolder")}</p>;
	const { machine, folder } = project.at;
	return <InProject folder={folder} held={held} key={`${machine}:${folder}`} machine={machine} />;
}

type OnMachine = { readonly held: Held; readonly machine: MachineId };

function InProject({ held, machine, folder }: OnMachine & { readonly folder: string }) {
	const { sessions, readers } = useFolderSessions(machine);
	const roots = useMemo(() => [folder], [folder]);
	return (
		<>
			{readers}
			<Explorer held={held} machine={machine} roots={roots} sessions={sessions} />
		</>
	);
}

/** Outside a project: the machines the reader may use, and the projects on the one picked. */
function Machines({ held, workspace }: { readonly held: Held; readonly workspace: Props["workspace"] }) {
	const { t } = useMessages(messages);
	const machines = useUsableMachines(workspace);
	const [picked, pick] = useState<MachineId>();
	// Each press asks anew, so one on a machine that could not be reached tries again.
	const [tries, setTries] = useState(0);
	if (machines === undefined) return null;
	const machine = machines.find((each) => each.machine === picked)?.machine ?? machines[0]?.machine;
	if (machine === undefined) return <p className={styles.note}>{t("noMachine")}</p>;
	return (
		<div className={styles.machines}>
			{machines.length < 2 ? null : (
				<fieldset className={styles.tabs}>
					<legend className={styles.quiet}>{t("machine")}</legend>
					{machines.map((each) => (
						<button
							aria-pressed={each.machine === machine}
							key={each.machine}
							onClick={() => {
								pick(each.machine);
								setTries(tries + 1);
							}}
							type="button"
						>
							{each.name}
							{each.status === "unavailable" ? <small> ({t("offline")})</small> : null}
						</button>
					))}
				</fieldset>
			)}
			<OnOneMachine held={held} key={`${machine}:${tries}`} machine={machine} />
		</div>
	);
}

function OnOneMachine({ held, machine }: OnMachine) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [bases, setBases] = useState<readonly string[]>();
	const ask = useEffectEvent(async () => {
		const answer = await action.overlap((ctx) => held.can.write!.bases(machine, ctx));
		if (answer.kind === "done") setBases(answer.value);
	});
	useEffect(() => void ask(), []);
	if (bases === undefined) return action.error === undefined ? null : <ErrorLine text={action.error} />;
	if (bases.length === 0) return <p className={styles.note}>{t("noBases")}</p>;
	return <Bases bases={bases} held={held} machine={machine} />;
}

function Bases({ held, machine, bases }: OnMachine & { readonly bases: readonly string[] }) {
	const { sessions, readers } = useFolderSessions(machine);
	const { roots, readers: projects } = useRoots(machine, bases);
	return (
		<>
			{readers}
			{projects}
			<Explorer held={held} machine={machine} roots={roots} sessions={sessions} />
		</>
	);
}

/** What the right side shows: a file with its changes, or a repository's changes; its answers as they came (JSON). */
type Shown = {
	readonly kind: "file" | "repo";
	readonly path: string;
	readonly file: string | undefined;
	readonly diff: string | undefined;
};
type Chosen = Pick<Shown, "kind" | "path">;

/** `map` with `key` at `value`: the same map where it is so already, so an unchanged answer draws nothing again. */
function withEntry(map: ReadonlyMap<string, string>, key: string, value: string): ReadonlyMap<string, string> {
	return map.get(key) === value ? map : new Map(map).set(key, value);
}

function Explorer({
	held,
	machine,
	roots,
	sessions,
}: OnMachine & {
	readonly roots: readonly string[];
	readonly sessions: readonly SessionAt[];
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	useWarmCodeColors();
	const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
	const [listed, setListed] = useState<ReadonlyMap<string, string>>(new Map());
	/** Each repository's state by its folder. */
	const [states, setStates] = useState<ReadonlyMap<string, string>>(new Map());
	const [chosen, setChosen] = useState<Chosen>();
	const [shown, setShown] = useState<Shown>();
	const [refreshing, setRefreshing] = useState(false);
	const [readAt, setReadAt] = useState<Date>();
	const listings = useMemo(
		() => new Map([...listed].map(([path, answer]) => [path, JSON.parse(answer) as Listing])),
		[listed],
	);
	const repos = useMemo(
		() => [...states.values()].map((answer) => indexOf(JSON.parse(answer) as GitStatus)),
		[states],
	);
	const picks = useRef(0);

	const load = async (path: string): Promise<GitStatus | undefined> => {
		const answer = await action.overlap((ctx) => held.can.write!.list({ machine, path }, ctx));
		if (answer.kind !== "done") return undefined;
		setListed((last) => withEntry(last, path, answer.value));
		// A project's folder may be inside a repository; any other folder's is known from the one above it.
		if (!(JSON.parse(answer.value) as Listing).repo && !roots.includes(path)) return undefined;
		const state = await action.overlap((ctx) => held.can.write!.status({ machine, path }, ctx));
		const status = state.kind === "done" ? (JSON.parse(state.value) as GitStatus | null) : null;
		if (state.kind !== "done" || status === null) return undefined;
		setStates((last) => withEntry(last, status.root, state.value));
		return status;
	};

	/** Reads what `pick` shows; a later pick's answer is never replaced by an earlier one's. */
	const show = async (pick: Chosen, repo: string | undefined, gone = false) => {
		const seq = ++picks.current;
		setChosen(pick);
		const [file, diff] = await Promise.all([
			pick.kind === "repo" || gone
				? undefined
				: action.overlap((ctx) => held.can.write!.file({ machine, path: pick.path }, ctx)),
			repo === undefined
				? undefined
				: action.overlap((ctx) =>
						held.can.write!.diff(
							{ machine, repo, path: pick.kind === "repo" ? "" : pick.path.slice(repo.length + 1) },
							ctx,
						),
					),
		]);
		if (seq !== picks.current) return;
		const next: Shown = {
			...pick,
			file: file?.kind === "done" ? file.value : undefined,
			diff: diff?.kind === "done" ? diff.value : undefined,
		};
		setShown((last) =>
			last?.path === next.path && last.kind === next.kind && last.file === next.file && last.diff === next.diff
				? last
				: next,
		);
	};
	const showFile = (path: string) =>
		show({ kind: "file", path }, repoOf(path, repos)?.status.root, gitStateOf(path, repos) === "deleted");

	const refresh = async () => {
		const again =
			chosen === undefined
				? undefined
				: chosen.kind === "file"
					? showFile(chosen.path)
					: show(chosen, repoOf(chosen.path, repos)?.status.root);
		await Promise.all([...[...open].map(load), again]);
		setReadAt(new Date());
	};
	const onRefresh = async () => {
		setRefreshing(true);
		await refresh();
		setRefreshing(false);
	};
	const openFolder = async (path: string) => {
		setOpen((last) => new Set(last).add(path));
		const seq = picks.current;
		const status = await load(path);
		setReadAt((last) => last ?? new Date());
		// A repository opened shows its changes, unless something else was picked meanwhile.
		if (status !== undefined && seq === picks.current) void show({ kind: "repo", path }, status.root);
	};

	// The first root opens by itself: in a project it is the only one.
	const first = roots[0];
	const start = useEffectEvent((path: string) => void openFolder(path));
	useEffect(() => {
		if (first !== undefined) start(first);
	}, [first]);
	const again = useEffectEvent(() => {
		if (document.visibilityState === "visible" && !refreshing) void refresh();
	});
	useEffect(() => {
		const timer = setInterval(() => again(), EVERY_MS);
		return () => clearInterval(timer);
	}, []);

	const onFolder = (path: string) => {
		if (!open.has(path)) return void openFolder(path);
		setOpen((last) => {
			const next = new Set(last);
			next.delete(path);
			return next;
		});
	};

	const tree: Tree = {
		open,
		listings,
		repos,
		chosen: chosen?.path,
		sessions,
		onFolder,
		onFile: (path) => void showFile(path),
	};
	return (
		<div className={styles.explorer}>
			<section className={styles.side}>
				<div className={styles.bar}>
					<button className={styles.refresh} disabled={refreshing} onClick={onRefresh} type="button">
						{t("refresh")}
					</button>
					{readAt === undefined ? null : (
						<small className={styles.quiet} data-read-at="">
							{t("asOf")} {readAt.toLocaleTimeString()}
						</small>
					)}
				</div>
				<ErrorLine text={action.error} />
				<ul className={styles.tree}>
					{roots.map((root) => (
						<Folder depth={0} key={root} name={root.split("/").at(-1) || root} path={root} tree={tree} />
					))}
				</ul>
			</section>
			<section className={styles.pane}>
				{shown !== undefined && shown.path === chosen?.path ? (
					<Pane key={`${shown.kind}:${shown.path}`} repo={repoOf(shown.path, repos)} shown={shown} />
				) : (
					<p>{t("choose")}</p>
				)}
			</section>
		</div>
	);
}

type Tree = {
	readonly open: ReadonlySet<string>;
	readonly listings: ReadonlyMap<string, Listing>;
	readonly repos: readonly GitIndex[];
	readonly chosen: string | undefined;
	readonly sessions: readonly SessionAt[];
	readonly onFolder: (path: string) => void;
	readonly onFile: (path: string) => void;
};

/** A row's indent: a step per level. */
const indent = (depth: number) => ({ paddingLeft: 4 + depth * 16 });

function Folder({
	path,
	name,
	depth,
	tree,
}: {
	readonly path: string;
	readonly name: string;
	readonly depth: number;
	readonly tree: Tree;
}) {
	const { t } = useMessages(messages);
	const isOpen = tree.open.has(path);
	const listing = isOpen ? tree.listings.get(path) : undefined;
	const mark = markOfFolder(path, tree.sessions);
	const git = gitStateOf(path, tree.repos);
	const repo = tree.repos.find(({ status }) => status.root === path)?.status;
	const deleted = isOpen ? deletedIn(path, tree.repos) : [];
	const Arrow = isOpen ? ExpandMoreIcon : ChevronRightIcon;
	const Icon = isOpen ? FolderOpenIcon : FolderIcon;
	return (
		<li>
			<button
				aria-expanded={isOpen}
				className={styles.row}
				data-chosen={tree.chosen === path || undefined}
				data-folder-mark={mark}
				onClick={() => tree.onFolder(path)}
				style={indent(depth)}
				title={path}
				type="button"
			>
				<Arrow className={styles.icon} />
				<Icon className={styles.icon} />
				<span className={styles.name}>{name}</span>
				{mark === undefined ? null : (
					<small className={styles.label}>● {t(mark === "active" ? "agentActive" : "sessionOpen")}</small>
				)}
				<span className={styles.end}>
					{repo === undefined ? null : <Branch status={repo} />}
					{git === undefined ? null : <GitMark state={git} />}
				</span>
			</button>
			{listing === undefined ? null : (
				<ul className={styles.tree}>
					{listing.entries.map((entry) => {
						const at = `${path === "/" ? "" : path}/${entry.name}`;
						return entry.dir ? (
							<Folder depth={depth + 1} key={entry.name} name={entry.name} path={at} tree={tree} />
						) : (
							<FileRow depth={depth + 1} key={entry.name} name={entry.name} path={at} tree={tree} />
						);
					})}
					{deleted
						.filter((name) => !listing.entries.some((entry) => entry.name === name))
						.map((name) => (
							<FileRow depth={depth + 1} key={name} name={name} path={`${path}/${name}`} tree={tree} />
						))}
					{listing.entries.length === 0 && deleted.length === 0 ? (
						<li className={styles.hint} style={indent(depth + 2)}>
							{t("empty")}
						</li>
					) : null}
					{listing.more > 0 ? (
						<li className={styles.hint} style={indent(depth + 2)}>
							{t("more")} (+{listing.more})
						</li>
					) : null}
				</ul>
			)}
		</li>
	);
}

function FileRow({
	path,
	name,
	depth,
	tree,
}: {
	readonly path: string;
	readonly name: string;
	readonly depth: number;
	readonly tree: Tree;
}) {
	const git = gitStateOf(path, tree.repos);
	return (
		<li>
			<button
				className={styles.row}
				data-chosen={tree.chosen === path || undefined}
				onClick={() => tree.onFile(path)}
				style={indent(depth)}
				title={path}
				type="button"
			>
				<span className={styles.icon} />
				<DescriptionIcon className={styles.icon} />
				<span className={styles.name} data-git={git}>
					{name}
				</span>
				<span className={styles.end}>{git === undefined ? null : <GitMark state={git} />}</span>
			</button>
		</li>
	);
}

/** Git's own letters for a file's state; a dot on a folder with changes inside. */
const LETTERS = { modified: "M", added: "A", untracked: "U", deleted: "D", renamed: "R", conflict: "!", inside: "●" };

function GitMark({ state }: { readonly state: keyof typeof LETTERS }) {
	const { t } = useMessages(messages);
	return (
		<span aria-label={t(state)} className={styles.git} data-git={state} role="img" title={t(state)}>
			{LETTERS[state]}
		</span>
	);
}

/** A repository's branch, and the commits not pushed and not pulled. */
function Branch({ status }: { readonly status: GitStatus }) {
	const { t } = useMessages(messages);
	return (
		<small className={styles.quiet}>
			{status.branch}
			{status.ahead > 0 ? <span title={t("ahead")}> ↑{status.ahead}</span> : null}
			{status.behind > 0 ? <span title={t("behind")}> ↓{status.behind}</span> : null}
		</small>
	);
}

function Pane({ shown, repo }: { readonly shown: Shown; readonly repo: GitIndex | undefined }) {
	const { t } = useMessages(messages);
	const file = useMemo(
		() => (shown.file === undefined ? undefined : (JSON.parse(shown.file) as FileText)),
		[shown.file],
	);
	const diff = useMemo(
		() => (shown.diff === undefined ? undefined : (JSON.parse(shown.diff) as DiffText)),
		[shown.diff],
	);
	const changed = diff !== undefined && (diff.kind !== "diff" || diff.diff !== "");
	// A changed file opens at its changes, until the reader picks.
	const [picked, pick] = useState<"file" | "diff">();
	const view = shown.kind === "repo" ? "diff" : (picked ?? (changed ? "diff" : "file"));
	return (
		<>
			<header className={styles.head}>
				<h3 className={styles.path}>{shown.path}</h3>
				{shown.kind === "repo" && repo !== undefined ? (
					<p className={styles.facts}>
						{t("branch")}: {repo.status.branch} · {t("ahead")}: {repo.status.ahead} · {t("behind")}:{" "}
						{repo.status.behind} · {t("changed")}: {repo.status.files.length}
					</p>
				) : null}
				{shown.kind === "file" && diff !== undefined ? (
					<div className={styles.tabs}>
						{(["file", "diff"] as const).map((each) => (
							<button aria-pressed={view === each} key={each} onClick={() => pick(each)} type="button">
								{t(each)}
							</button>
						))}
					</div>
				) : null}
			</header>
			{view === "diff" ? (
				diff === undefined ? null : (
					<DiffView heads={shown.kind === "repo"} text={diff} />
				)
			) : file === undefined ? (
				<p>{t("gone")}</p>
			) : file.kind === "text" ? (
				<Code language={languageOf(shown.path)} text={file.text} />
			) : (
				<p>{t(file.kind)}</p>
			)}
		</>
	);
}

/** `text` in its language's colors beside its line numbers, which a selection leaves out. */
function Code({ text, language }: { readonly text: string; readonly language: string | undefined }) {
	const numbers = useMemo(
		() =>
			text
				.split("\n")
				.map((_, index) => index + 1)
				.join("\n"),
		[text],
	);
	return (
		<div className={styles.code}>
			<pre aria-hidden="true" className={styles.gutter}>
				{numbers}
			</pre>
			<pre className={styles.text} data-language={language} data-selectable="">
				<CodeText code={text} language={language} />
			</pre>
		</div>
	);
}
