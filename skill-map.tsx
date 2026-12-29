// The skill map: each skill's level as five notches with the target marked, and behind it the evidence.
import { type ThingViewProps, useAction } from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { useState } from "react";
import type { Check, CourseState, RecordKind, Skill } from "./contract.ts";
import { isDue, LEVELS, needs, openBranch, progress, skillsIn } from "./rules.ts";
import styles from "./tutor.module.css";

const PHASES = {
	later: "Not started",
	diagnostic: "Finding your level",
	learning: "Learning",
	assessment: "Final assessment",
	done: "Passed",
} as const;
const RESULT = { pass: "Right", partial: "Partly", fail: "Wrong", told: "Asked to be told" } as const;

export function Notches({ level, target }: { readonly level: number; readonly target: number }) {
	return (
		<span className={styles.notches} role="img" aria-label={`Level ${level} of 5, ${LEVELS[level]}`}>
			{[1, 2, 3, 4, 5].map((n) => (
				<span key={n} data-on={n <= level} data-target={n === target} />
			))}
		</span>
	);
}

export function Meter({ course }: { readonly course: CourseState }) {
	const percent = Math.round(progress(course) * 100);
	return (
		<span className={styles.meter} title={`${percent}% of the way to the target in the branches opened so far`}>
			<span className={styles.track}>
				<span style={{ width: `${percent}%` }} />
			</span>
			{percent}%
		</span>
	);
}

/** Every branch with its skills; a skill opens to what it rests on. `onDrop` for those who may change the course. */
export function SkillMap({
	course,
	onDrop,
}: {
	readonly course: CourseState;
	readonly onDrop?: ((skill: string) => void) | undefined;
}) {
	const [open, setOpen] = useState<string>();
	const now = Date.now();
	const working = openBranch(course);
	if (course.branches.length === 0)
		return <p className={styles.quiet}>The tutor draws your map in the first lesson, from your goal.</p>;
	return (
		<div className={styles.map}>
			{course.branches.map((branch) => (
				<section key={branch.id} data-open={branch === working} data-phase={branch.phase}>
					<header>
						<h3>{branch.name}</h3>
						<span className={styles.phase}>{PHASES[branch.phase]}</span>
					</header>
					{skillsIn(course, branch.id).map((skill) => (
						<div key={skill.id} className={styles.skill}>
							<button
								type="button"
								aria-expanded={open === skill.id}
								onClick={() => setOpen(open === skill.id ? undefined : skill.id)}
							>
								<span className={styles.skillName}>
									{skill.name}
									{isDue(skill, now) && <span className={styles.due}>Review due</span>}
								</span>
								<Notches level={skill.level} target={course.target} />
							</button>
							{open === skill.id && <Evidence course={course} skill={skill} onDrop={onDrop} />}
						</div>
					))}
				</section>
			))}
		</div>
	);
}

function Evidence({
	course,
	skill,
	onDrop,
}: {
	readonly course: CourseState;
	readonly skill: Skill;
	readonly onDrop: ((skill: string) => void) | undefined;
}) {
	const [sure, setSure] = useState(false);
	const need = needs(course, skill);
	const checks = course.checks.filter((c) => c.skill === skill.id).reverse();
	const wrong = course.misconceptions.filter((m) => m.skill === skill.id && m.settledAt === null);
	return (
		<div className={styles.evidence}>
			<p>
				<strong>{LEVELS[skill.level]}.</strong> {skill.about}
			</p>
			{need !== undefined && (
				<p className={styles.quiet}>
					For “{LEVELS[skill.level + 1]}”: {need}.
				</p>
			)}
			{wrong.map((m) => (
				<p key={m.id} className={styles.wrong}>
					To unlearn: {m.text}
				</p>
			))}
			{checks.length === 0 ? (
				<p className={styles.quiet}>No questions yet.</p>
			) : (
				<ol>
					{checks.map((c) => (
						<Answer key={c.n} check={c} />
					))}
				</ol>
			)}
			{onDrop !== undefined && (
				<button type="button" className={styles.text} onClick={() => (sure ? onDrop(skill.id) : setSure(true))}>
					{sure ? "Press again to remove it and its answers for good" : "Remove this skill"}
				</button>
			)}
		</div>
	);
}

/** `text` with its `code` set as code. */
function coded(text: string) {
	// biome-ignore lint/suspicious/noArrayIndexKey: the pieces of one unchanging text
	return text.split("`").map((part, i) => (i % 2 === 1 ? <code key={i}>{part}</code> : part));
}

function Answer({ check }: { readonly check: Check }) {
	return (
		<li data-result={check.result}>
			<p>{coded(check.question)}</p>
			{check.answer !== "" && <blockquote>{coded(check.answer)}</blockquote>}
			<small>
				<b>{RESULT[check.result]}</b> · level {check.tests}
				{check.diagnostic
					? " · finding your level"
					: check.unprompted && check.result === "pass"
						? " · unprompted"
						: ""}{" "}
				· <TimeAgo at={check.at} />
			</small>
		</li>
	);
}

/** The record on its own, as Coding shows it beside a lesson. */
export function RecordScreen({ held }: ThingViewProps<typeof RecordKind, ["course"]>) {
	const { course } = held.data;
	const edit = held.can.edit;
	const action = useAction(held);
	return (
		<div className={`${styles.theme} ${styles.page}`}>
			<div className={styles.titled}>
				<h1>{course.topic}</h1>
				<Meter course={course} />
			</div>
			{action.error && <p role="alert">{action.error}</p>}
			<SkillMap
				course={course}
				onDrop={edit && ((skill) => void action.run((ctx) => edit.dropSkill({ skill }, ctx)))}
			/>
		</div>
	);
}
