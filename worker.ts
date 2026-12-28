import { defineFacet, obj, opt, str, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	MAKER_NOTE,
	makeAsAgents,
	type SessionObjects,
	thingTools,
	WORKSPACE_FROM,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { ExplorerKind } from "./contract.ts";
export default defineFacet((_host, self) => {
	thingTools(self, ExplorerKind, {
		description: "Browse all local project folders as a folder tree, file contents and Git diffs.",
		tools: ({ here }) => [make(here)],
	});
});
function make(here: SessionObjects["here"]) {
	return defineTool({
		name: "make",
		description: `Makes a project explorer ${WORKSPACE_FROM}: in a project it shows that project's folder, elsewhere all local projects. ${MAKER_NOTE}`,
		parameters: obj({ workspace: opt(WorkspaceId), name: str({ min: 1, max: 200 }) }),
		structuredOutputSchema: obj({ explorer: str() }),
		execute: async ({ workspace, name }, _a, context) =>
			answered({
				explorer: await chord(
					(ctx) => makeAsAgents(here, workspace, ExplorerKind, { name, input: {} }, ctx),
					context,
				),
			}),
	});
}
