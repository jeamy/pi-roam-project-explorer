// The overview: the projects by state (an agent runs, one needs someone, done, no session), each with when something
// last happened there and its sessions to open. Live: it follows every run as it starts and ends.

import { type Context, type EpochMs, PI_WORKSPACE, RolePlaces, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ErrorLine,
	useAction,
	useArchived,
	useHeld,
	useLinks,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, useEffect, useEffectEvent, useMemo, useState } from "react";
import { messages } from "./messages.ts";
import { type OtherPi, type Others, rowsOfPlaces } from "./other-pis.ts";
import styles from "./overview.module.css";
import { type Order, type ProjectInfo, projectsOf, type SessionInfo, STATES, type State, shownOf } from "./overview.ts";
import { PeerPis } from "./peer-pis.ts";
import { openInTab } from "./pi-tabs.ts";
import { PROJECT_PLACES, SESSION_PLACES } from "./places.ts";

const LIST = ["list"] as const;
/** How many of a project's sessions show before "more". */
const FEW = 3;

/** How often the other Pis are read again while the page shows. */
const EVERY_MS = 30_000;

type ReadOthers = (input: string, ctx: Context) => Promise<string>;

/** The other Pis' projects, read again while the page shows; `undefined` until read, or without the right to. */
function useOthers(read: ReadOthers | undefined): Others | undefined {
	const action = useAction();
	const [answer, setAnswer] = useState<string>();
	const load = useEffectEvent(async () => {
		if (read === undefined || document.visibilityState !== "visible") return;
		const got = await action.overlap((ctx) => read("", ctx));
		if (got.kind === "done") setAnswer(got.value);
	});
	const may = read !== undefined;
	useEffect(() => {
		if (!may) return;
		void load();
		const again = () => void load();
		const timer = setInterval(again, EVERY_MS);
		document.addEventListener("visibilitychange", again);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", again);
		};
	}, [may]);
	return useMemo(() => (answer === undefined ? undefined : (JSON.parse(answer) as Others)), [answer]);
}

/** Another Pi's projects, as this one's, with where they open. */
function projectsAt({ name, url, places }: OtherPi): ProjectInfo[] {
	const { projects, sessions, archived } = rowsOfPlaces(places);
	return projectsOf(projects, sessions, archived).map((project) => ({
		...project,
		machine: name,
		// The address a place is found at by its id alone, wherever it lives.
		base: `${url}/at/w`,
	}));
}

export function Overview({ readOthers }: { readonly readOthers: ReadOthers | undefined }) {
	const { t } = useMessages(messages);
	const projects = useHeld(RolePlaces, PROJECT_PLACES, LIST);
	const sessions = useHeld(RolePlaces, SESSION_PLACES, LIST);
	const archived = useArchived(PI_WORKSPACE);
	const action = useAction();
	const others = useOthers(readOthers);
	const [peers, setPeers] = usePageSlot(PeerPis);
	const origins = others?.others.map(({ url }) => new URL(url).origin);
	const learned = origins === undefined || origins.join() === peers.join();
	useEffect(() => {
		if (!learned && origins !== undefined) setPeers(origins);
	});
	const [chosen, setChosen] = useState<string>();
	const elsewhere = useMemo(() => others?.others.flatMap(projectsAt) ?? [], [others]);
	const loaded = archived.kind === "ready" ? archived.rows.length : -1;
	const moreAfter = archived.kind === "ready" && archived.moreAfter;
	const loadMore = useEffectEvent(() => {
		if (archived.kind === "ready") void action.overlap((ctx) => archived.more(ctx));
	});
	// Each page that came asks for the next; one that fails asks for none, so it ends there.
	useEffect(() => {
		if (loaded >= 0 && moreAfter) loadMore();
	}, [loaded, moreAfter]);
	const projectRows = projects.kind === "ready" ? projects.held.data.list.rows : undefined;
	const sessionRows = sessions.kind === "ready" ? sessions.held.data.list.rows : undefined;
	const archivedRows = archived.kind === "ready" ? archived.rows : undefined;
	const all = useMemo(
		() =>
			projectRows === undefined || sessionRows === undefined
				? undefined
				: projectsOf(
						projectRows,
						sessionRows,
						(archivedRows ?? []).filter((row) => row.kind === SessionWorkspace.name),
					),
		[projectRows, sessionRows, archivedRows],
	);
	if (all === undefined)
		return projects.kind === "loading" || sessions.kind === "loading" ? null : (
			<p className={styles.empty}>{t("noProjects")}</p>
		);
	return (
		<>
			<ErrorLine text={action.error} />
			{others === undefined || others.others.length === 0 ? null : (
				<div className={styles.machines}>
					{[others.here, ...others.others.map(({ name }) => name), undefined].map((name) => (
						<button
							aria-pressed={chosen === name}
							key={name ?? "*"}
							onClick={() => setChosen(name)}
							title={name === undefined ? undefined : `${t("onlyPi")} ${name}`}
							type="button"
						>
							{name ?? t("both")}
						</button>
					))}
				</div>
			)}
			{others?.others
				.filter(({ name, error }) => error !== "" && (chosen === undefined || chosen === name))
				.map(({ name, error }) => (
					<p className={styles.failed} key={name} role="alert">
						{name}: {t("otherFailed")} {error}
					</p>
				))}
			<ProjectList
				projects={[...all.map((project) => ({ ...project, machine: others?.here })), ...elsewhere].filter(
					({ machine }) => chosen === undefined || machine === chosen,
				)}
			/>
		</>
	);
}

const TITLES = { working: "stateWorking", attention: "stateAttention", done: "stateDone", none: "stateNone" } as const;

/** The projects given, to filter, search and sort. */
export function ProjectList({ projects }: { readonly projects: readonly ProjectInfo[] }) {
	const { t } = useMessages(messages);
	const [only, setOnly] = useState<State>();
	const [search, setSearch] = useState("");
	const [order, setOrder] = useState<Order>("activity");
	const [showsNone, setShowsNone] = useState(false);
	const shown = shownOf(projects, search, order);
	const groups = STATES.map((state) => ({ state, found: shown.filter((project) => project.state === state) })).filter(
		({ state, found }) => found.length > 0 && (only === undefined || only === state),
	);
	return (
		<div className={styles.overview}>
			<div className={styles.tiles}>
				{STATES.map((state) => {
					const count = projects.filter((project) => project.state === state).length;
					return (
						<button
							aria-pressed={only === state}
							className={styles.tile}
							data-state={state}
							key={state}
							onClick={() => setOnly(only === state ? undefined : state)}
							type="button"
						>
							<strong>{count}</strong>
							<span className={styles.label}>
								<Dot state={state} /> {t(TITLES[state])}
							</span>
						</button>
					);
				})}
			</div>
			<div className={styles.tools}>
				<input
					aria-label={t("search")}
					className={styles.search}
					onChange={(event) => setSearch(event.target.value)}
					placeholder={t("search")}
					type="search"
					value={search}
				/>
				<label>
					{t("sortBy")}{" "}
					<select onChange={(event) => setOrder(event.target.value as Order)} value={order}>
						<option value="activity">{t("sortActivity")}</option>
						<option value="name">{t("sortName")}</option>
					</select>
				</label>
			</div>
			{groups.map(({ state, found }) => {
				// Most projects have no session: they stay folded in until asked for.
				const folds = state === "none" && only !== "none" && search.trim() === "";
				const open = !folds || showsNone;
				return (
					<section className={styles.group} key={state}>
						<h3>
							{folds ? (
								<button aria-expanded={open} onClick={() => setShowsNone(!showsNone)} type="button">
									{open ? "▾" : "▸"} {t(TITLES[state])} ({found.length})
								</button>
							) : (
								<>
									{t(TITLES[state])} ({found.length})
								</>
							)}
						</h3>
						{open ? (
							<ul className={state === "none" ? styles.compact : styles.list}>
								{found.map((project) => (
									<ProjectCard key={`${project.base ?? ""}/${project.id}`} project={project} />
								))}
							</ul>
						) : null}
					</section>
				);
			})}
			{groups.length === 0 ? <p className={styles.empty}>{t("nothingFound")}</p> : null}
		</div>
	);
}

/**
 * A link to a place: of this Pi in the page, of another one (`base`) in that Pi's one tab, which goes there without
 * loading again (`pi-tabs.ts`). With a key held it opens as any link does. No `rel`: with `noopener` (which `noreferrer`
 * implies) the browser would not find the tab; the other Pi is one of ours.
 */
function PlaceLink({
	id,
	base,
	children,
	...props
}: {
	readonly id: string;
	readonly base: string | undefined;
	readonly children: ReactNode;
	readonly className?: string | undefined;
	readonly title?: string;
}) {
	const links = useLinks();
	const tab = base === undefined ? undefined : `pi ${new URL(base).host}`;
	return base === undefined || tab === undefined ? (
		<a href={links.href({ kind: "workspace", workspace: id as WorkspaceId })} {...props}>
			{children}
		</a>
	) : (
		<a
			href={`${base}/${id}`}
			onClick={(event) => {
				if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
				event.preventDefault();
				openInTab(base, id, tab);
			}}
			referrerPolicy="no-referrer"
			target={tab}
			{...props}
		>
			{children} ↗
		</a>
	);
}

function ProjectCard({ project }: { readonly project: ProjectInfo }) {
	const { t } = useMessages(messages);
	const [all, setAll] = useState(false);
	const live = project.sessions.filter((session) => !session.archived);
	const few = live.slice(0, FEW);
	const shown = all ? project.sessions : few;
	const hidden = project.sessions.length - few.length;
	return (
		<li className={styles.card} data-project={project.name} data-state={project.state}>
			<div className={styles.head}>
				<Dot state={project.state} />
				<span className={styles.name}>
					{project.id === "" ? (
						t("noProject")
					) : (
						<PlaceLink base={project.base} id={project.id}>
							{project.name}
						</PlaceLink>
					)}
					{project.machine ? <span className={styles.machine}>{project.machine}</span> : null}
					{project.where.length === 0 ? null : <small>{project.where.join(" › ")}</small>}
				</span>
				{project.at === 0 ? null : <When at={project.at} label={t("lastActivity")} />}
			</div>
			{shown.length === 0 ? null : (
				<ul className={styles.sessions}>
					{shown.map((session) => (
						<SessionLine base={project.base} key={session.id} session={session} />
					))}
				</ul>
			)}
			{hidden > 0 ? (
				<button aria-expanded={all} className={styles.more} onClick={() => setAll(!all)} type="button">
					{all ? t("less") : `${hidden} ${t(live.length > FEW ? "moreSessions" : "archivedSessions")}`}
				</button>
			) : null}
		</li>
	);
}

function SessionLine({ session, base }: { readonly session: SessionInfo; readonly base: string | undefined }) {
	const { t } = useMessages(messages);
	return (
		<li data-state={session.state}>
			<span className={styles.state}>
				<Dot state={session.state} /> {session.archived ? t("archived") : t(TITLES[session.state])}
			</span>
			{session.archived ? (
				<span className={styles.title} title={session.name}>
					{session.name}
				</span>
			) : (
				<PlaceLink base={base} className={styles.title} id={session.id} title={session.name}>
					{session.name}
				</PlaceLink>
			)}
			<When at={session.at} label={session.archived ? t("archived") : t("lastActivity")} />
		</li>
	);
}

/** A date and time, and how long ago that is. */
function When({ at, label }: { readonly at: number; readonly label: string }) {
	const { locale } = useMessages(messages);
	const date = new Date(at);
	const text = new Intl.DateTimeFormat(locale, {
		...({ day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" } as const),
		...(date.getFullYear() === new Date().getFullYear() ? {} : ({ year: "numeric" } as const)),
	}).format(date);
	return (
		<time className={styles.when} dateTime={date.toISOString()} title={`${label}: ${date.toLocaleString(locale)}`}>
			{text} <TimeAgo at={at as EpochMs} className={styles.ago} />
		</time>
	);
}

/** A state's mark; its words stand beside it. */
function Dot({ state }: { readonly state: State }) {
	return <span aria-hidden className={styles.dot} data-state={state} />;
}
