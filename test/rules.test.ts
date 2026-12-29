import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { type EpochMs, epochPlus } from "@earendil-works/pi-roam/v1";
import { type CourseState, EMPTY, type NewCheck } from "../contract.ts";
import { changeMap, check, isDue, needs, openBranch, place } from "../rules.ts";

const DAY = 86_400_000;
let course: CourseState;
let now: EpochMs;
let q = 0;
const [A, B] = ["s2", "s3"];
const skill = (id: string) => {
	const found = course.skills.find((s) => s.id === id);
	assert.ok(found);
	return found;
};
const later = (days: number) => {
	now = epochPlus(now, days * DAY);
};
const ask = (id: string, more: Partial<NewCheck> = {}) =>
	check(
		course,
		{
			skill: id,
			kind: "apply",
			tests: 4,
			question: `question ${++q}`,
			answer: "an answer",
			result: "pass",
			unprompted: true,
			...more,
		},
		{ now, lesson: "one" },
	);

beforeEach(() => {
	course = structuredClone({ ...EMPTY, topic: "Rust" });
	now = 1_800_000_000_000 as EpochMs;
	changeMap(course, {
		branches: [{ name: "Ownership", about: "" }],
		add: [
			{ name: "Moves", about: "" },
			{ name: "Borrows", about: "" },
		],
	});
});
const taught = (a = 0, b = 0) => {
	for (let i = 0; i < 3; i++) ask(A, { result: "fail" });
	place(
		course,
		{
			levels: [
				{ skill: A, level: a },
				{ skill: B, level: b },
			],
		},
		{ now, lesson: "one" },
	);
};

describe("the diagnostic", () => {
	it("moves no level, and places above 1 only after three questions", () => {
		ask(A);
		ask(A);
		assert.equal(skill(A).level, 0);
		const levels = [
			{ skill: A, level: 2 },
			{ skill: B, level: 0 },
		];
		assert.throws(() => place(course, { levels }, { now, lesson: "one" }), /at least 3/);
		ask(B);
		place(course, { levels }, { now, lesson: "one" });
		assert.equal(skill(A).level, 2);
		assert.throws(() => place(course, { levels }, { now, lesson: "one" }), /earned/);
	});
	it("gives its answers no weight as evidence later", () => {
		ask(A);
		ask(A);
		taught();
		ask(A);
		assert.equal(skill(A).level, 0);
	});
});

describe("a level", () => {
	beforeEach(() => taught(1, 1));
	it("needs two different questions right, one unprompted", () => {
		ask(A, { question: "Why does this move?" });
		ask(A, { question: "why does this move" });
		assert.equal(skill(A).level, 1, "the same question twice is one check");
		ask(A);
		assert.equal(skill(A).level, 4);
		ask(B, { unprompted: false });
		ask(B, { unprompted: false });
		assert.equal(skill(B).level, 1);
		assert.match(needs(course, skill(B)) ?? "", /unprompted/);
	});
	it("goes only as high as the questions were hard", () => {
		ask(A, { tests: 2 });
		ask(A, { tests: 5 });
		assert.equal(skill(A).level, 2);
	});
	it("is not raised by partial answers", () => {
		for (let i = 0; i < 5; i++) ask(A, { result: "partial" });
		assert.equal(skill(A).level, 1);
	});
	it("does not count an answer right after a miss as unprompted", () => {
		ask(A, { result: "fail" });
		ask(A, { unprompted: true });
		ask(A, { unprompted: false });
		assert.equal(skill(A).level, 1);
		ask(A);
		assert.equal(skill(A).level, 4);
	});
	it("falls on a failure within it, and old evidence no longer counts", () => {
		ask(A);
		ask(A);
		ask(A, { result: "fail", tests: 3 });
		assert.equal(skill(A).level, 3);
		ask(B);
		ask(A);
		assert.equal(skill(A).level, 3);
		ask(A);
		assert.equal(skill(A).level, 4);
	});
	it("does not fall on a failure above it", () => {
		ask(A, { result: "fail", tests: 5 });
		assert.equal(skill(A).level, 1);
	});
	it("reaches 5 only with an edge case and teaching it back", () => {
		ask(A, { tests: 5 });
		ask(A, { tests: 5, kind: "edge" });
		assert.equal(skill(A).level, 4);
		ask(A, { tests: 5, kind: "teach" });
		assert.equal(skill(A).level, 5);
	});
});

describe("reviews", () => {
	beforeEach(() => {
		taught(1, 1);
		ask(A);
		ask(A);
	});
	it("spread out as they are passed from memory at the skill's level", () => {
		assert.equal(isDue(skill(A), now), false);
		later(1);
		assert.equal(isDue(skill(A), now), true);
		ask(A, { tests: 1 });
		assert.equal(isDue(skill(A), now), true, "an easy question is no review");
		ask(A);
		later(2);
		assert.equal(isDue(skill(A), now), false);
		later(1);
		assert.equal(isDue(skill(A), now), true);
	});
	it("start over after a failure", () => {
		later(1);
		ask(A);
		ask(A, { result: "fail" });
		assert.equal(skill(A).streak, 0);
		later(1);
		assert.equal(isDue(skill(A), now), true);
	});
	it("are mixed in after four questions in a row on one skill", () => {
		let told = "";
		for (let i = 0; i < 4; i++) told = ask(B, { result: "partial" });
		assert.match(told, /re-test s2 Moves/);
	});
});

describe("the final assessment", () => {
	beforeEach(() => {
		taught(3, 3);
		for (const id of [A, A, B, B]) ask(id);
	});
	it("starts when every skill is at the target, and needs each skill and one integrative problem", () => {
		assert.equal(openBranch(course)?.phase, "assessment");
		ask(A);
		ask(B);
		assert.equal(openBranch(course)?.phase, "assessment");
		assert.match(ask(A, { kind: "integrate" }), /passed/);
		assert.equal(openBranch(course)?.phase, "done");
	});
	it("goes back to teaching when a skill falls", () => {
		ask(A, { result: "fail" });
		assert.equal(openBranch(course)?.phase, "learning");
	});
});

it("settles a misconception only with a right answer", () => {
	taught();
	ask(A, { result: "fail", misconception: "Moves copy the heap" });
	const id = course.misconceptions[0]?.id ?? "";
	assert.throws(() => ask(A, { result: "partial", settles: [id] }), /right answer/);
	ask(A, { settles: [id] });
	assert.equal(course.misconceptions[0]?.settledAt, now);
});
