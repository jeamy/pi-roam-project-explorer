// How a Pi Roam project's row looks in the coding app's rail: at its end how long ago something last happened in its
// sessions and a dot with their state (an agent runs, one needs someone, done); a project without a session is dimmed.
// The sessions are those at any level below the project, whatever folder they work in, so a folded group shows what
// runs inside it.

import { type EpochMs, RolePlaces, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { FolderIcon, FolderOpenIcon, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailRow, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { statusOfPlace } from "./marks.ts";
import { messages } from "./messages.ts";
import { SESSION_PLACES } from "./places.ts";
import styles from "./rail-projects.module.css";

const LIST = ["list"] as const;

export const PROJECT_ROWS: CodingRailRow = { kind: Project.name, icon: ProjectIcon, mark: ProjectMark };

function useProjectStatus(project: WorkspaceId) {
	const places = useHeld(RolePlaces, SESSION_PLACES, LIST);
	return places.kind === "ready" ? statusOfPlace(project, places.held.data.list.rows) : undefined;
}

/** The row's folder; its open form shows while the row's fold is open (the style sheet reads the fold). */
export function ProjectIcon({ row }: { readonly row: RailRow }) {
	const status = useProjectStatus(row.workspace);
	return (
		<span className={styles.icon} data-project-mark={status?.state}>
			<span className={styles.folded}>
				<FolderIcon />
			</span>
			<span className={styles.open}>
				<FolderOpenIcon />
			</span>
		</span>
	);
}

const TITLES = { working: "stateWorking", attention: "stateAttention", done: "stateDone" } as const;

/** The time and the dot at the row's end, named for those who can't tell its colour. */
export function ProjectMark({ row }: { readonly row: RailRow }) {
	const { t, locale } = useMessages(messages);
	const status = useProjectStatus(row.workspace);
	if (status === undefined || status.state === "none") return null;
	const label = t(TITLES[status.state]);
	const when = status.at === 0 ? "" : `\n${t("lastActivity")}: ${new Date(status.at).toLocaleString(locale)}`;
	return (
		<span className={styles.end} title={`${label}${when}`}>
			<TimeAgo at={status.at as EpochMs} className={styles.time} />
			<span aria-label={label} className={styles.dot} data-project-mark={status.state} role="img" />
		</span>
	);
}
