// The course on the server: its folder and its record, made with it, and the record's one stored value. Every change
// runs in one transaction of that value, through the rules.
import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
	type Ctx,
	defineFacet,
	epochNow,
	forbidden,
	type PiRoamPrincipal,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import {
	callerOf,
	OneThing,
	type Requirement,
	Things,
	thingServer,
	type WorkspaceMaking,
	workspaceServer,
} from "@earendil-works/pi-roam/v1/server";
import {
	checkMachine,
	machineAnswer,
	machineTick,
	placedLocation,
} from "@earendil-works/pi-roam/v1/server/environments";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { type SessionDefaults, SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import { Course, CourseState, EMPTY, RecordKind, TutorApp } from "./contract.ts";
import { tutorPlugin } from "./plugin.ts";
import { changeMap, check, drop, note, place } from "./rules.ts";

const Value = tutorPlugin.thingValue(RecordKind, "course-state", { version: 1, schema: CourseState, empty: EMPTY });

export default defineFacet((host) => {
	workspaceServer(host, Course, {
		making: async ({ parent, input, by }, ctx) => {
			const { folder, ...brief } = input;
			const above = await nearestDefaults(parent, ctx);
			const { location, requires } = await courseFolder(parent, folder, brief.topic, by, ctx);
			const defaults: SessionDefaults = {
				model: above.model,
				location: { kind: "folder", location },
				shared: above.shared,
				opensWith: above.opensWith,
			};
			return {
				opensWith: { kind: "app", app: TutorApp },
				requires,
				things: [
					{ kind: SessionDefaultsKind, name: "Session defaults", input: { defaults }, fixed: true },
					{ kind: RecordKind, name: "Learning record", input: brief, fixed: true },
				],
			};
		},
	});
	thingServer(host, RecordKind, {
		values: [Value],
		making: async ({ thing, input }, ctx) => {
			await Value.start(
				thing,
				{
					...EMPTY,
					topic: input.topic.trim(),
					goal: input.goal?.trim() ?? "",
					background: input.background?.trim() ?? "",
					target: input.target ?? 4,
				},
				ctx,
			);
		},
		implement: ({ thing, caller, self }) => {
			const value = Value.at(self, thing);
			const who = () => ({ now: epochNow(), lesson: caller.kind === "agent" ? caller.session : "" });
			/** Runs a rule on the record and answers what it tells the tutor. */
			const told = async (rule: (course: CourseState) => string, ctx: Ctx<PiRoamPrincipal>) => {
				let report = "";
				await value.update((course) => {
					report = rule(course);
					return course;
				}, ctx);
				return { report };
			};
			return {
				course: () => value.value,
				changeMap: (change, ctx) => told((course) => changeMap(course, change), ctx),
				place: (levels, ctx) => told((course) => place(course, levels, who()), ctx),
				check: (given, ctx) => told((course) => check(course, given, who()), ctx),
				note: (given, ctx) => told((course) => note(course, given, who()), ctx),
				setBrief: ({ topic, goal, background, target }, ctx) =>
					value.update((course) => {
						course.topic = topic.trim();
						if (goal !== undefined) course.goal = goal.trim();
						if (background !== undefined) course.background = background.trim();
						if (target !== undefined) course.target = target;
						return course;
					}, ctx),
				dropSkill: ({ skill }, ctx) =>
					value.update((course) => {
						drop(course, skill);
						return course;
					}, ctx),
			};
		},
	});
});

/** Where a course's lessons work: `folder`, which must exist, else ~/Learning/<topic>, made here once the maker may. */
async function courseFolder(
	parent: WorkspaceId,
	folder: string | undefined,
	topic: string,
	by: WorkspaceMaking<unknown>["by"],
	ctx: Ctx<PiRoamPrincipal>,
) {
	const device = (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value;
	if (device === "") throw forbidden("tutor: this device is not available for the course's folder");
	const machine = device as MachineId;
	const caller = callerOf(by);
	if (caller.kind !== "server")
		checkMachine(machine, caller, await machineAnswer(await ctx.get(Things, {}), parent, machine, caller, ctx));
	const tick = machineTick(caller);
	const requires: Requirement[] =
		tick === undefined ? [] : [{ kind: "answer", workspace: parent, thing: machine, caller, tick }];
	const made = folder?.replace(/^~(?=\/|$)/, homedir()) ?? join(homedir(), "Learning", folderName(topic));
	if (folder === undefined) await mkdir(made, { recursive: true });
	return { location: await placedLocation(parent, { machine, folder: made }, ctx), requires };
}

/** `topic` as a folder's name: "C++ & Rust" is `c-rust`. */
export function folderName(topic: string): string {
	const name = topic
		.normalize("NFKD")
		.toLowerCase()
		.replace(/\p{M}+/gu, "")
		.replace(/[^\p{L}\p{N}]+/gu, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 60);
	return name === "" ? "course" : name;
}
