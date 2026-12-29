// The tutor in a lesson: while a session's agents hold a course's record, they get how to teach, the record, and four
// tools that write it. A session outside a course gets none of this.
import { defineFacet, withTicks } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { defineTool, getThingWith, type HeldThing, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { MapChange, NewCheck, NewNote, Placement, RecordKind } from "./contract.ts";
import { recordText, TEACHING } from "./teaching.ts";

const said = ({ report }: { report: string }) => ({ output: [{ type: "text" as const, text: report }] });

export default defineFacet((_host, self) => {
	thingHarness(self, RecordKind, (things) => {
		// Nearest last: a course inside a course teaches its own.
		const held = things.at(-1);
		if (held === undefined || !held.granted.has("teach")) return {};
		return {
			tools: tools(held.thing),
			prompt: [
				{ key: "tutor", render: () => TEACHING },
				{
					key: "tutor-record",
					render: () => {
						const course = withTicks(held.ref, "read")?.course.value;
						return course === undefined ? undefined : recordText(course, Date.now());
					},
				},
			],
		};
	});
});

function tools(record: HeldThing<typeof RecordKind>["thing"]) {
	return [
		defineTool({
			name: "course_map",
			direct: true,
			scope: "main",
			description:
				"Draws or changes the course's skill map: adds branches, opens one, adds skills to the open one. In one call " +
				"the branches come first, then open, drop and add.",
			parameters: MapChange,
			execute: async (change, _api, context) =>
				said(
					await chord(
						async (ctx) => (await getThingWith(RecordKind, record, "teach", ctx)).changeMap(change, ctx),
						context,
					),
				),
		}),
		defineTool({
			name: "course_place",
			direct: true,
			scope: "main",
			description:
				"Ends the open branch's diagnostic: a starting level for each of its skills. Place low when unsure.",
			parameters: Placement,
			execute: async (levels, _api, context) =>
				said(
					await chord(
						async (ctx) => (await getThingWith(RecordKind, record, "teach", ctx)).place(levels, ctx),
						context,
					),
				),
		}),
		defineTool({
			name: "course_check",
			direct: true,
			scope: "main",
			description:
				"Records one settled question and how the learner did. Answers what it means for the level and what to do next.",
			parameters: NewCheck,
			execute: async (given, _api, context) =>
				said(
					await chord(
						async (ctx) => (await getThingWith(RecordKind, record, "teach", ctx)).check(given, ctx),
						context,
					),
				),
		}),
		defineTool({
			name: "course_note",
			direct: true,
			scope: "main",
			description: "Leaves a note for the next lesson's tutor. One per lesson: a later one replaces it.",
			parameters: NewNote,
			execute: async (given, _api, context) =>
				said(
					await chord(
						async (ctx) => (await getThingWith(RecordKind, record, "teach", ctx)).note(given, ctx),
						context,
					),
				),
		}),
	];
}
