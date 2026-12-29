// The Tutor app: the shelf of courses, a course (its map and lessons), and a lesson (the conversation beside the map).
import {
	type ChildRow,
	NO_TIME,
	PI_WORKSPACE,
	type SessionId,
	sessionOf,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	type AppProps,
	ErrorLine,
	HostedView,
	homePath,
	NotAvailable,
	useAction,
	useLinks,
	usePageSlot,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { firstOffered, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { FirstLogin, TimeAgo, useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { type FormEvent, useState } from "react";
import { Course, type CourseState, TutorApp } from "./contract.ts";
import { Kickoff, Lesson } from "./lesson.tsx";
import { useRecord } from "./record.ts";
import { asText, isDue, openBranch } from "./rules.ts";
import { Meter, SkillMap } from "./skill-map.tsx";
import styles from "./tutor.module.css";

const CHILDREN = ["children"] as const;
const at = (workspace: WorkspaceId) => ({ kind: "workspace", workspace }) as const;
const CODING = { kind: "app", app: CodingApp } as const;

export function Tutor({ path, focus, route }: AppProps) {
	const links = useLinks();
	const course = path.findLast((row) => row.kind === Course.name);
	const last = path.at(-1);
	const session = last?.kind === SessionWorkspace.name ? sessionOf(last.workspace) : undefined;
	// Switch app brings along whatever was open. Outside a course that is nothing of ours: the courses show.
	if (course === undefined) return <Shelf />;
	if (focus !== null && focus.kind !== "workspace")
		return (
			<div className={styles.theme}>
				<HostedView
					target={focus}
					piece={route.inner}
					onPiece={(piece, how) => (how === "push" ? route.go(undefined, piece) : route.replace(undefined, piece))}
				/>
			</div>
		);
	const name = course.name ?? "Course";
	return (
		<div className={styles.theme} data-tutor="">
			<nav className={styles.crumbs}>
				<a href={homePath([], TutorApp)}>Courses</a>
				{session === undefined ? null : <a href={links.href(at(course.workspace))}>{name}</a>}
				{session === undefined ? null : (
					<a className={styles.end} href={links.href(at(session), CODING)}>
						Open in Coding
					</a>
				)}
			</nav>
			{session === undefined ? (
				<CoursePage key={course.workspace} workspace={course.workspace} />
			) : (
				<Lesson key={session} session={session} course={course.workspace} />
			)}
		</div>
	);
}

function Shelf() {
	const hold = useWorkspace(PI_WORKSPACE, CHILDREN);
	const [making, setMaking] = useState(false);
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind !== "ready") return null;
	const courses = hold.held.data.children.rows
		.filter((row) => row.kind === Course.name && row.presence.kind === "present")
		.sort((a, b) => touched(b) - touched(a));
	const make = hold.held.can.make;
	const asking = make !== undefined && (making || courses.length === 0);
	return (
		<div className={styles.theme} data-tutor="">
			<main className={styles.page}>
				{asking ? (
					<NewCourse hold={hold.held} onCancel={courses.length > 0 ? () => setMaking(false) : undefined} />
				) : (
					<div className={styles.titled}>
						<h1>Courses</h1>
						{make && (
							<button type="button" className={styles.primary} onClick={() => setMaking(true)}>
								New course
							</button>
						)}
					</div>
				)}
				{courses.length > 0 && (
					<ul className={styles.shelf} aria-label="Courses">
						{courses.map((row) => (
							<CourseRow key={row.workspace} row={row} />
						))}
					</ul>
				)}
				{courses.length === 0 && !make && <p>No courses are shared with you.</p>}
			</main>
		</div>
	);
}

const touched = (row: ChildRow) => (row.presence.kind === "present" ? row.presence.touchedAt : NO_TIME);

function CourseRow({ row }: { readonly row: ChildRow }) {
	const links = useLinks();
	const hold = useRecord(row.workspace);
	const course = hold.kind === "ready" ? hold.held.data.course : undefined;
	const due = course === undefined ? 0 : dueIn(course);
	return (
		<li>
			<a href={links.href(at(row.workspace))}>
				<span>
					<b>{row.name}</b>
					<span className={styles.quiet}>{course === undefined ? "" : standing(course)}</span>
				</span>
				{due > 0 && <span className={styles.due}>{reviews(due)}</span>}
				{course !== undefined && course.skills.length > 0 && <Meter course={course} />}
			</a>
		</li>
	);
}

const dueIn = (course: CourseState) => course.skills.filter((s) => isDue(s, Date.now())).length;
const reviews = (count: number) => `${count} ${count === 1 ? "review" : "reviews"} due`;
function standing(course: CourseState): string {
	const branch = openBranch(course);
	if (branch === undefined) return "Not started";
	if (course.branches.every((b) => b.phase === "done")) return "All branches passed";
	return branch.phase === "diagnostic" ? `Finding your level in ${branch.name}` : branch.name;
}

type PiHeld = Extract<ReturnType<typeof useWorkspace<typeof CHILDREN>>, { kind: "ready" }>["held"];

function NewCourse({ hold, onCancel }: { readonly hold: PiHeld; readonly onCancel: (() => void) | undefined }) {
	const links = useLinks();
	const action = useAction(hold);
	const [topic, setTopic] = useState("");
	const make = hold.can.make;
	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (make === undefined || topic.trim() === "") return;
		const form = new FormData(event.currentTarget);
		const text = (name: string) => String(form.get(name) ?? "").trim();
		const folder = text("folder");
		const made = await action.run((ctx) =>
			make.makeWorkspace(
				{
					kind: Course.name,
					name: topic.trim(),
					input: {
						topic: topic.trim(),
						goal: text("goal"),
						background: text("background"),
						target: Number(form.get("target")),
						...(folder === "" ? {} : { folder }),
					},
				},
				ctx,
			),
		);
		if (made.kind === "done") links.open(at(made.value.workspace));
	}
	return (
		<form className={styles.form} onSubmit={submit}>
			<label className={styles.big}>
				<h1>What do you want to learn?</h1>
				<input
					name="topic"
					value={topic}
					maxLength={200}
					required
					autoComplete="off"
					placeholder="Rust, typography, software architecture…"
					onChange={(e) => setTopic(e.currentTarget.value)}
				/>
			</label>
			<label>
				What should you be able to do at the end?
				<textarea
					name="goal"
					rows={2}
					maxLength={1500}
					placeholder="Write a small CLI without fighting the borrow checker"
				/>
			</label>
			<label>
				What do you know already?
				<textarea
					name="background"
					rows={2}
					maxLength={1500}
					placeholder="Years of TypeScript, no systems programming"
				/>
			</label>
			<fieldset>
				<legend>How far?</legend>
				<label>
					<input type="radio" name="target" value="4" defaultChecked /> Independent: you can use it without help
				</label>
				<label>
					<input type="radio" name="target" value="5" /> Mastery: you can teach it and handle the edge cases
				</label>
			</fieldset>
			<label>
				Folder for exercises
				<input name="folder" maxLength={4096} placeholder="Leave empty for a new one in ~/Learning" />
			</label>
			<ErrorLine text={action.error} />
			<div className={styles.actions}>
				<button type="submit" className={styles.primary} disabled={action.pending || topic.trim() === ""}>
					{action.pending ? "Making the course…" : "Make course"}
				</button>
				{onCancel && (
					<button type="button" onClick={onCancel}>
						Cancel
					</button>
				)}
			</div>
		</form>
	);
}

function CoursePage({ workspace }: { readonly workspace: WorkspaceId }) {
	const place = useWorkspace(workspace, CHILDREN);
	const record = useRecord(workspace);
	const action = useAction(place.kind === "ready" ? place.held : undefined);
	const dropping = useAction(record.kind === "ready" ? record.held : undefined);
	const links = useLinks();
	// As Pi's own start screen picks it: the nearest defaults' model, else the first one offered.
	const offered = useSessionModels(workspace, "new");
	const nearest = useNearestDefaults(workspace);
	const known = offered.kind === "ready" && nearest.kind === "ready";
	const model = known ? (nearest.defaults?.model ?? firstOffered(offered.rows) ?? null) : null;
	const [, begin] = usePageSlot(Kickoff);
	const [copied, setCopied] = useState(false);
	if (place.kind === "failed") return <ErrorLine text={place.error} />;
	if (record.kind === "failed") return <ErrorLine text={record.error} />;
	if (place.kind === "unavailable" || record.kind === "unavailable") return <NotAvailable />;
	if (place.kind !== "ready" || record.kind !== "ready") return null;
	const { course } = record.held.data;
	const make = place.held.can.make;
	const edit = record.held.can.edit;
	const lessons = place.held.data.children.rows
		.filter((row) => row.kind === SessionWorkspace.name)
		.sort((a, b) => touched(b) - touched(a));
	const latest = lessons[0];
	const due = dueIn(course);
	async function start() {
		if (make === undefined) return;
		const made = await action.run((ctx) =>
			make.makeWorkspace(
				{ kind: SessionWorkspace.name, name: `Lesson ${lessons.length + 1}`, input: { model } },
				ctx,
			),
		);
		if (made.kind !== "done") return;
		const session: SessionId = sessionOf(made.value.workspace);
		begin({
			session,
			text:
				lessons.length === 0
					? "Let's start."
					: due > 0
						? "Let's start the next lesson with a review."
						: "Let's start the next lesson.",
		});
		links.open(at(session));
	}
	return (
		<main className={styles.page}>
			<div className={styles.titled}>
				<h1>{course.topic}</h1>
				{course.skills.length > 0 && <Meter course={course} />}
			</div>
			{course.goal !== "" && <p className={styles.goal}>{course.goal}</p>}
			<div className={styles.actions}>
				{latest !== undefined && (
					<a className={due > 0 ? undefined : styles.primary} href={links.href(at(latest.workspace))}>
						Continue {latest.name}
					</a>
				)}
				{make && (
					<button
						type="button"
						className={latest === undefined || due > 0 ? styles.primary : undefined}
						disabled={action.pending || model === null}
						onClick={start}
					>
						{latest === undefined ? "Start first lesson" : due > 0 ? `New lesson, ${reviews(due)}` : "New lesson"}
					</button>
				)}
			</div>
			{known && model === null && <FirstLogin workspace={workspace} />}
			<ErrorLine text={action.error ?? dropping.error} />
			<div className={styles.columns}>
				<section>
					<h2>Skill map</h2>
					<SkillMap
						course={course}
						onDrop={edit && ((skill) => void dropping.run((ctx) => edit.dropSkill({ skill }, ctx)))}
					/>
				</section>
				<section>
					<h2>Lessons</h2>
					{lessons.length === 0 ? (
						<p className={styles.quiet}>
							The first one asks a few questions to find your level. Nothing is taught until it has.
						</p>
					) : (
						<ul className={styles.lessons}>
							{lessons.map((row) => (
								<li key={row.workspace}>
									<a href={links.href(at(row.workspace))}>{row.name}</a>
									<TimeAgo at={touched(row)} />
									<p>{course.notes.find((n) => n.lesson === sessionOf(row.workspace))?.covered}</p>
								</li>
							))}
						</ul>
					)}
					{course.skills.length > 0 && (
						<button
							type="button"
							className={styles.text}
							onClick={() => void navigator.clipboard.writeText(asText(course)).then(() => setCopied(true))}
						>
							{copied ? "Copied" : "Copy progress as text"}
						</button>
					)}
				</section>
			</div>
		</main>
	);
}
