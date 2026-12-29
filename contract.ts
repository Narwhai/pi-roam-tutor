// What a course is. A course is a workspace: its lessons are sessions in it, and its one learning record is a fixed
// thing in it, so every lesson's tutor reads and writes the same record however many conversations come and go.
import {
	arr,
	bool,
	described,
	EpochMs,
	editor,
	int,
	method,
	nullable,
	obj,
	oneOf,
	opt,
	participant,
	type Static,
	str,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { tutorPlugin } from "./plugin.ts";

export const TutorApp = tutorPlugin.app("app");
export const MapView = tutorPlugin.view("map");

const Id = str({ min: 1, max: 20 });
const Name = str({ min: 1, max: 120, pattern: "\\S" });
const Line = str({ max: 400 });
const Prose = str({ max: 1500 });
const Level = int({ min: 0, max: 5 });

/** Kinds of question. `edge` and `teach` are what level 5 needs; `integrate` is what a final assessment needs. */
export const CHECK_KINDS = [
	"recall",
	"predict",
	"explain",
	"find-flaw",
	"apply",
	"exercise",
	"edge",
	"teach",
	"integrate",
] as const;
/** `told`: the learner asked for the answer instead. */
export const RESULTS = ["pass", "partial", "fail", "told"] as const;

export const Branch = obj({
	id: Id,
	name: Name,
	about: Line,
	/** `later` until it is opened; then diagnosed, taught, assessed and done. */
	phase: oneOf("later", "diagnostic", "learning", "assessment", "done"),
	/** The last check before its assessment began: later ones count for it. */
	since: int(),
});
export type Branch = Static<typeof Branch>;

export const Skill = obj({
	id: Id,
	branch: Id,
	name: Name,
	about: Line,
	level: Level,
	/** The last check before the level was last lowered: only later ones count as evidence for raising it. */
	since: int(),
	/** Reviews passed in a row, which spaces the next one. */
	streak: int(),
	reviewAt: nullable(EpochMs),
});
export type Skill = Static<typeof Skill>;

export const Check = obj({
	n: int(),
	skill: Id,
	at: EpochMs,
	/** The lesson's session, as text: a link while it exists. */
	lesson: str({ max: 200 }),
	kind: oneOf(...CHECK_KINDS),
	/** The level the question demands. */
	tests: int({ min: 1, max: 5 }),
	question: Prose,
	answer: Prose,
	result: oneOf(...RESULTS),
	/** Recalled with no help or reminder just before it. */
	unprompted: bool(),
	diagnostic: bool(),
});
export type Check = Static<typeof Check>;

export const Misconception = obj({ id: Id, skill: Id, text: Line, at: EpochMs, settledAt: nullable(EpochMs) });
export const LessonNote = obj({ lesson: str({ max: 200 }), at: EpochMs, covered: Prose, next: Prose });

export const CourseState = obj({
	topic: str({ max: 200 }),
	goal: Prose,
	background: Prose,
	/** The level every skill must reach: 4 independent, 5 able to teach it. */
	target: int({ min: 4, max: 5 }),
	branches: arr(Branch),
	/** The branch being worked on. */
	branch: nullable(Id),
	skills: arr(Skill),
	checks: arr(Check),
	misconceptions: arr(Misconception),
	notes: arr(LessonNote),
	/** The last number given out: ids and checks count up from it. */
	last: int(),
});
export type CourseState = Static<typeof CourseState>;

export const EMPTY: CourseState = {
	topic: "",
	goal: "",
	background: "",
	target: 4,
	branches: [],
	branch: null,
	skills: [],
	checks: [],
	misconceptions: [],
	notes: [],
	last: 0,
};

const Brief = {
	topic: str({ min: 1, max: 200, pattern: "\\S" }),
	goal: opt(Prose),
	background: opt(Prose),
	target: opt(int({ min: 4, max: 5 })),
};
const Named = obj({ name: Name, about: Line });

// What the tutor's tools take. `worker.ts` gives them to the model as they are, so descriptions belong here.
export const MapChange = obj({
	branches: opt(described(arr(Named, { max: 12 }), "Branches to add. A narrow topic has one.")),
	open: opt(described(str({ max: 120 }), "The id or exact name of the branch to work on now.")),
	add: opt(described(arr(Named, { max: 10 }), "Skills to add to the open branch: concrete, each testable.")),
	drop: opt(described(arr(Id, { max: 20 }), "Skill ids to remove. Only when the learner asks.")),
});
export type MapChange = Static<typeof MapChange>;

export const Placement = obj({
	levels: described(
		arr(obj({ skill: Id, level: int({ min: 0, max: 3 }) }), { min: 1, max: 40 }),
		"A starting level, 0 to 3, for every skill of the open branch.",
	),
});
export type Placement = Static<typeof Placement>;

export const NewCheck = obj({
	skill: Id,
	kind: oneOf(...CHECK_KINDS),
	tests: described(int({ min: 1, max: 5 }), "The level the question demands, whatever the learner's level is."),
	question: described(str({ min: 1, max: 1500 }), "The question as asked, shortened if long."),
	answer: described(Prose, "What the learner actually said or did, in their words. Add nothing."),
	result: described(
		oneOf(...RESULTS),
		"pass: right without help. partial: vague, incomplete, or right only after narrower questions. " +
			"fail: wrong and had to be explained. told: they asked for the answer.",
	),
	unprompted: described(
		bool(),
		"True only if nothing said shortly before gave the answer away and no hint was given.",
	),
	misconception: opt(described(str({ min: 1, max: 400 }), "A wrong belief this answer revealed, in one sentence.")),
	settles: opt(described(arr(Id, { max: 10 }), "Misconception ids this answer shows are gone.")),
});
export type NewCheck = Static<typeof NewCheck>;

export const NewNote = obj({
	covered: described(
		str({ min: 1, max: 1500 }),
		"What the lesson covered and how the learner did, plainly. The learner reads it too.",
	),
	next: described(str({ min: 1, max: 1500 }), "Where the next lesson starts and what to watch for."),
});
export type NewNote = Static<typeof NewNote>;

/** What the tutor is told after a change: words for the model. */
const Report = obj({ report: str() });

/** The record: one per course, made with it. */
export const RecordKind = tutorPlugin.thing("record", {
	version: 1,
	state: { course: CourseState },
	methods: {
		changeMap: method(MapChange, Report),
		place: method(Placement, Report),
		check: method(NewCheck, Report),
		note: method(NewNote, Report),
		setBrief: method(obj(Brief)),
		dropSkill: method(obj({ skill: Id })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["course"], atLeast: viewer },
		// The tutor alone writes evidence: agents have at most Participant on a thing above their session.
		teach: {
			label: messages.message("tickTeach"),
			for: "agents",
			gives: ["read", "changeMap", "place", "check", "note"],
			atLeast: participant,
		},
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["read", "setBrief", "dropSkill"],
			atLeast: editor,
		},
	},
	input: obj(Brief),
});

/** A course. `folder` is a full path or starts with ~/; without one, a folder is made under ~/Learning. */
export const Course = tutorPlugin.workspace("course", {
	leaf: false,
	make: { atLeast: editor, for: "people" },
	input: obj({ ...Brief, folder: opt(str({ min: 1, max: 4096 })) }),
});
