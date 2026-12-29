import { idOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import { RecordKind } from "./contract.ts";

const READ = ["course"] as const;

/** The record of course `workspace`: the one thing of its kind living in it. */
export function useRecord(workspace: WorkspaceId) {
	const things = useThings(workspace, { kind: RecordKind });
	const row = things.kind === "ready" ? things.rows.find((r) => r.from === null) : undefined;
	return useThing(RecordKind, workspace, row === undefined ? undefined : idOf(RecordKind, row), READ);
}
