// What the plugin holds of the places the reader may see: one hold each, shared by the rail's rows, the explorer and the
// overview.

import { PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";

/** Every session, with its activity. */
export const SESSION_PLACES = {
	under: PI_WORKSPACE,
	kind: SessionWorkspace.name,
	containers: false,
	makes: "",
	activity: true,
};
/** Every project. */
export const PROJECT_PLACES = { ...SESSION_PLACES, kind: Project.name, activity: false };
