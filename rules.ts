// The rules of a course, with no clock, store or model in them. The tutor reports what it asked and what it got;
// levels, reviews and phases follow from that here, so no amount of encouragement in a conversation can raise a level.
// Every change edits `course` in place and answers what to tell the tutor. A refusal throws and changes nothing kept.
import { type EpochMs, epochPlus, invalid } from "@earendil-works/pi-roam/v1";
import type { Branch, Check, CourseState, MapChange, NewCheck, NewNote, Placement, Skill } from "./contract.ts";

export const LEVELS = ["Unaware", "Heard of it", "Follows along", "With help", "Independent", "Can teach it"] as const;
const DAY = 24 * 60 * 60 * 1000;
/** Days until the next review, by reviews passed in a row. */
export const INTERVALS = [1, 3, 7, 16, 35, 90] as const;
/** The questions a diagnostic asks before it may place anyone above level 1. */
const DIAGNOSTIC_MIN = 3;
/** Checks kept per skill, the newest: far more than any rule looks back on. */
const KEPT = 30;
/** Checks in a row on one skill before the tutor is told to mix in another. */
const RUN = 4;

type Who = { readonly now: EpochMs; readonly lesson: string };

const refuse = (why: string) => invalid("args", `tutor: ${why}`);
export const skillOf = (course: CourseState, id: string) => course.skills.find((s) => s.id === id);
export const openBranch = (course: CourseState) => course.branches.find((b) => b.id === course.branch);
export const skillsIn = (course: CourseState, branch: string) => course.skills.filter((s) => s.branch === branch);
export const isDue = (skill: Skill, now: number) => skill.reviewAt !== null && skill.reviewAt <= now;
const asked = (text: string) =>
	text
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();

/** How far the opened branches are, 0 to 1: levels reached of levels wanted. */
export function progress(course: CourseState, skills: readonly Skill[] = course.skills): number {
	if (skills.length === 0) return 0;
	return skills.reduce((sum, s) => sum + Math.min(s.level, course.target), 0) / (skills.length * course.target);
}

function evidence(course: CourseState, skill: Skill, level: number): Check[] {
	return course.checks.filter(
		(c) => c.skill === skill.id && c.n > skill.since && !c.diagnostic && c.result === "pass" && c.tests >= level,
	);
}

/** What is missing before `skill` may be called `level`; empty when nothing is. */
function missing(course: CourseState, skill: Skill, level: number): string[] {
	const passed = evidence(course, skill, level);
	const distinct = new Set(passed.map((c) => asked(c.question))).size;
	const out: string[] = [];
	if (distinct < 2) out.push(`${2 - distinct} more right ${distinct === 1 ? "answer" : "answers"} at level ${level}`);
	if (!passed.some((c) => c.unprompted)) out.push("one of them unprompted");
	if (level === 5) {
		if (!passed.some((c) => c.kind === "edge")) out.push("an edge case handled");
		if (!passed.some((c) => c.kind === "teach")) out.push("the idea taught back clearly");
	}
	return out;
}

/** What the next level of `skill` still needs, in words; `undefined` at level 5. */
export function needs(course: CourseState, skill: Skill): string | undefined {
	if (skill.level >= 5) return undefined;
	return missing(course, skill, skill.level + 1).join(", ") || undefined;
}

function earned(course: CourseState, skill: Skill): number {
	for (let level = 5; level > skill.level; level--) if (missing(course, skill, level).length === 0) return level;
	return skill.level;
}

const reached = (course: CourseState, branch: Branch) => {
	const skills = skillsIn(course, branch.id);
	return skills.length > 0 && skills.every((s) => s.level >= course.target);
};

/** What the final assessment of `branch` still lacks. */
export function assessmentLeft(course: CourseState, branch: Branch): string[] {
	const passed = course.checks.filter((c) => c.n > branch.since && c.result === "pass" && c.unprompted);
	const left = skillsIn(course, branch.id)
		.filter((s) => !passed.some((c) => c.skill === s.id))
		.map((s) => `a question on ${s.id} ${s.name}`);
	const inBranch = (c: Check) => skillOf(course, c.skill)?.branch === branch.id;
	if (!passed.some((c) => c.kind === "integrate" && inBranch(c))) left.push("one integrative problem");
	return left;
}

/** Moves the open branch between learning, assessment and done; answers what to say about it. */
function advance(course: CourseState): string | undefined {
	const branch = openBranch(course);
	if (branch === undefined) return undefined;
	if (branch.phase === "learning" && reached(course, branch)) {
		branch.phase = "assessment";
		branch.since = course.last;
		return `Every skill in "${branch.name}" is at ${course.target}. Tell the learner, then run the final assessment: ${assessmentLeft(course, branch).join("; ")}. Give no hints in it.`;
	}
	if (branch.phase !== "assessment") return undefined;
	if (!reached(course, branch)) {
		branch.phase = "learning";
		return "The assessment stops here: a skill fell below the target. Say so plainly and go back to teaching it.";
	}
	const left = assessmentLeft(course, branch);
	if (left.length > 0) return `The assessment still needs: ${left.join("; ")}.`;
	branch.phase = "done";
	const later = course.branches.filter((b) => b.phase === "later").map((b) => `${b.id} ${b.name}`);
	return `"${branch.name}" is passed. Summarise the weakest areas honestly from the record. ${
		later.length > 0
			? `Then offer the next branch: ${later.join(", ")}.`
			: "That was the last branch: the course is done."
	}`;
}

/** Adds and opens branches, adds and drops skills. */
export function changeMap(course: CourseState, change: MapChange): string {
	for (const { name, about } of change.branches ?? []) {
		if (course.branches.some((b) => asked(b.name) === asked(name)))
			throw refuse(`there is a branch "${name}" already`);
		course.branches.push({ id: `b${++course.last}`, name, about, phase: "later", since: 0 });
	}
	if (course.branches.length > 24) throw refuse("a course holds at most 24 branches");
	if (change.open !== undefined) {
		const branch = course.branches.find((b) => b.id === change.open || asked(b.name) === asked(change.open ?? ""));
		if (branch === undefined) throw refuse(`no branch "${change.open}"`);
		course.branch = branch.id;
	} else if (course.branch === null && course.branches.length === 1) course.branch = course.branches[0]?.id ?? null;
	const open = openBranch(course);
	for (const id of change.drop ?? []) drop(course, id);
	for (const { name, about } of change.add ?? []) {
		if (open === undefined) throw refuse("open a branch before adding skills to it");
		const skills = skillsIn(course, open.id);
		if (skills.length >= 10) throw refuse("a branch holds at most 10 skills: split it");
		if (skills.some((s) => asked(s.name) === asked(name))) throw refuse(`there is a skill "${name}" already`);
		const id = `s${++course.last}`;
		course.skills.push({ id, branch: open.id, name, about, level: 0, since: 0, streak: 0, reviewAt: null });
		if (open.phase === "later") open.phase = "diagnostic";
		// A finished or half-assessed branch that grows has something to learn again.
		else if (open.phase !== "diagnostic") open.phase = "learning";
	}
	if (open === undefined) return "Now open one branch and add its 4 to 10 skills.";
	const skills = skillsIn(course, open.id);
	if (skills.length === 0) return `"${open.name}" is open. Add its 4 to 10 skills.`;
	return `"${open.name}" (${open.phase}): ${skills.map((s) => `${s.id} ${s.name}`).join(", ")}.${
		open.phase === "diagnostic" ? " Ask 3 to 5 diagnostic questions, easy to hard, then place every skill." : ""
	}`;
}

/** Removes a skill and what was recorded of it. */
export function drop(course: CourseState, id: string): void {
	const skill = skillOf(course, id);
	if (skill === undefined) throw refuse(`no skill ${id}`);
	course.skills = course.skills.filter((s) => s.id !== id);
	course.checks = course.checks.filter((c) => c.skill !== id);
	course.misconceptions = course.misconceptions.filter((m) => m.skill !== id);
}

/** Ends the open branch's diagnostic with a starting level per skill. */
export function place(course: CourseState, { levels }: Placement, { now }: Who): string {
	const branch = openBranch(course);
	if (branch?.phase !== "diagnostic")
		throw refuse("only a branch in its diagnostic is placed; levels are earned after it");
	const skills = skillsIn(course, branch.id);
	const given = new Map(levels.map((l) => [l.skill, l.level]));
	const left = skills.filter((s) => !given.has(s.id));
	if (left.length > 0) throw refuse(`give every skill a level; missing ${left.map((s) => s.id).join(", ")}`);
	const questions = course.checks.filter((c) => c.diagnostic && skills.some((s) => s.id === c.skill)).length;
	if (questions < DIAGNOSTIC_MIN && levels.some((l) => l.level > 1))
		throw refuse(`${questions} diagnostic questions recorded; ask at least ${DIAGNOSTIC_MIN} before placing above 1`);
	for (const skill of skills) {
		skill.level = given.get(skill.id) ?? 0;
		skill.since = course.last;
		skill.reviewAt = skill.level >= 2 ? epochPlus(now, DAY) : null;
	}
	branch.phase = "learning";
	return "Placed. Show the learner where they stand in a sentence or two, propose where to start, and let them choose.";
}

function schedule(skill: Skill, check: Check, before: number, due: boolean): void {
	const inDays = (days: number) => epochPlus(check.at, days * DAY);
	if (check.result !== "pass") {
		if (check.tests > before) return;
		if (check.result === "fail") skill.streak = 0;
		skill.reviewAt = inDays(1);
	} else if (skill.level >= 2 && skill.reviewAt === null) skill.reviewAt = inDays(1);
	// Only a review at the level they are said to have, answered from memory, earns a longer rest.
	else if (due && check.unprompted && check.tests >= before) {
		skill.streak = Math.min(skill.streak + 1, INTERVALS.length - 1);
		skill.reviewAt = inDays(INTERVALS[skill.streak] ?? 90);
	}
}

/** Another skill worth a surprise question: one that is due, else the one longest unasked. */
function toMix(course: CourseState, now: number): Skill | undefined {
	const run = course.checks.slice(-RUN);
	const current = run.at(-1)?.skill;
	if (run.length < RUN || run.some((c) => c.skill !== current)) return undefined;
	const lastAsked = (s: Skill) => course.checks.findLast((c) => c.skill === s.id)?.n ?? 0;
	const others = course.skills.filter((s) => s.id !== current && s.level >= 2);
	return others.sort((a, b) => Number(isDue(b, now)) - Number(isDue(a, now)) || lastAsked(a) - lastAsked(b))[0];
}

/** Records a question and its answer, and moves the skill's level, its next review and the branch by the rules. */
export function check(course: CourseState, given: NewCheck, { now, lesson }: Who): string {
	const { misconception, settles, ...rest } = given;
	const skill = skillOf(course, given.skill);
	if (skill === undefined) throw refuse(`no skill ${given.skill}`);
	const branch = course.branches.find((b) => b.id === skill.branch);
	const previous = course.checks.at(-1);
	// Right after a miss on the same skill, the answer was just worked through: that is no recall.
	const justHelped = previous?.skill === skill.id && previous.lesson === lesson && previous.result !== "pass";
	const added: Check = {
		...rest,
		n: ++course.last,
		at: now,
		lesson,
		unprompted: given.unprompted && !justHelped,
		diagnostic: branch?.phase === "diagnostic",
	};
	course.checks.push(added);
	const kept = course.checks.filter((c) => c.skill === skill.id);
	if (kept.length > KEPT) course.checks = course.checks.filter((c) => c.skill !== skill.id || c.n > (kept[0]?.n ?? 0));
	if (misconception !== undefined)
		course.misconceptions.push({
			id: `m${++course.last}`,
			skill: skill.id,
			text: misconception,
			at: now,
			settledAt: null,
		});
	for (const id of settles ?? []) {
		const held = course.misconceptions.find((m) => m.id === id);
		if (held === undefined) throw refuse(`no misconception ${id}`);
		if (given.result !== "pass") throw refuse("only a right answer settles a misconception");
		held.settledAt = now;
	}
	if (added.diagnostic) {
		const count = course.checks.filter(
			(c) => c.diagnostic && skillOf(course, c.skill)?.branch === skill.branch,
		).length;
		return `Diagnostic question ${count} recorded. Don't teach yet. ${
			count < DIAGNOSTIC_MIN ? "Ask the next one." : "Ask another, up to 5, or place every skill."
		}`;
	}
	const before = skill.level;
	const due = isDue(skill, now);
	if (given.result === "fail" && given.tests <= before) {
		skill.level = before - 1;
		skill.since = added.n;
	} else if (given.result === "pass") skill.level = earned(course, skill);
	schedule(skill, added, before, due);

	const out = [
		skill.level === before
			? `${skill.name} stays at ${before}.`
			: `${skill.name} goes from ${before} to ${skill.level} (${LEVELS[skill.level]}). Tell the learner.`,
	];
	if (given.unprompted && justHelped) out.push("Not counted as unprompted: it follows a miss on the same skill.");
	const need = needs(course, skill);
	if (skill.level < course.target && need !== undefined) out.push(`For ${skill.level + 1}: ${need}.`);
	const moved = advance(course);
	if (moved !== undefined) out.push(moved);
	else {
		const mix = toMix(course, now);
		if (mix !== undefined)
			out.push(
				`${RUN} questions in a row on one skill. Next, unannounced, re-test ${mix.id} ${mix.name} at level ${mix.level}.`,
			);
	}
	return out.join(" ");
}

/** Keeps a lesson's note, one per lesson. */
export function note(course: CourseState, { covered, next }: NewNote, { now, lesson }: Who): string {
	course.notes = [...course.notes.filter((n) => n.lesson !== lesson), { lesson, at: now, covered, next }].slice(-50);
	return "Noted for the next lesson.";
}

/** A course as text to keep or paste elsewhere: the skill's "save state". */
export function asText(course: CourseState): string {
	const bar = (level: number) => "█".repeat(level * 2) + "░".repeat(10 - level * 2);
	const lines = [`Topic: ${course.topic}   overall: ${Math.round(progress(course) * 100)}%`];
	if (course.goal) lines.push(`Goal: ${course.goal}`);
	for (const branch of course.branches) {
		lines.push("", `${branch.name} (${branch.phase})`);
		for (const s of skillsIn(course, branch.id)) lines.push(`  [${bar(s.level)}] ${s.level}/5  ${s.name}`);
	}
	const open = course.misconceptions.filter((m) => m.settledAt === null);
	if (open.length > 0) lines.push("", "Misconceptions:", ...open.map((m) => `  - ${m.text}`));
	const last = course.notes.at(-1);
	if (last !== undefined) lines.push("", `Covered: ${last.covered}`, `Next: ${last.next}`);
	return lines.join("\n");
}
