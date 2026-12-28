// The addresses of the other Pis, as an overview in this browser read them last: only their pages may ask a tab of this
// Pi to show a place (`pi-tabs.ts`). Empty until an overview here showed them once.
import { arr, str } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";
import { projectExplorerPlugin } from "./plugin.ts";

export const PeerPis = plugin(projectExplorerPlugin.name).pageSlot<string[]>("peer-pis", {
	initial: [],
	stored: { version: 1, schema: arr(str()) },
});
