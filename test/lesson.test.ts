// A course on a real server with a scripted model: the record is made with the course, a lesson's tutor reads it and
// writes it through the rules, a refusal reaches the model in words, and a session elsewhere gets none of it.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { Course, RecordKind } from "../contract.ts";
import { folderName } from "../server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
let t: TestServer;
let owner: PagePerson;
let folder: string;
let course: WorkspaceId;

const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
const asOwner = async <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	(await t.client(owner, context)).root(fn, context);

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "tutor-"));
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	owner = await machineOwner(t, context);
	course = await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: owner.person } as const;
		const input = { topic: " Rust ", goal: "Write a CLI", folder };
		return (
			await makeWorkspace(things, Course, { workspace: await things.pi({}, ctx), name: "Rust", input, by }, ctx)
		).workspace;
	});
});
afterEach(async () => {
	await t?.close(context);
	await rm(folder, { recursive: true, force: true });
});

/** The record as the owner reads it once `ready` holds. */
const record = (ready: (checks: number, branches: number) => boolean) =>
	asOwner(async (ctx) => {
		const list = await ctx.get(ThingsList, { workspace: course, kind: RecordKind.name, from: "" });
		const [row] = (await until(list.list, (l) => l.rows.length > 0, within("the record", ctx))).rows;
		assert.ok(row);
		const ref = await ctx.get(RecordKind.contract, { workspace: course, thing: idOf(RecordKind, row)! });
		const read = withTicks(ref, "read")!;
		return structuredClone(
			await until(read.course, (c) => ready(c.checks.length, c.branches.length), within("the course", ctx)),
		);
	});

async function lesson(script: Parameters<typeof testModelProvider>[1]["script"]): Promise<SessionId> {
	const provider = await testModelProvider(t, { workspace: course, by: owner, script }, context);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	const session = await asServer(async (ctx) => {
		const by = { kind: "person", person: owner.person } as const;
		const things = await ctx.get(Things, {});
		const made = await makeWorkspace(
			things,
			SessionWorkspace,
			{ workspace: course, name: "Lesson 1", input: { model }, by },
			ctx,
		);
		return sessionOf(made.workspace);
	});
	await asOwner(async (ctx) => {
		const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
		const [row] = (await until(things.list, (l) => l.rows.length > 0, within("the agent", ctx))).rows;
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
		const main = (await until(agent.main, (key) => key !== null, within("its conversation", ctx)))!;
		const feed = await ctx.get(AgentConversation, { session, conversation: main });
		await withTicks(feed, "send")!.submit({ parts: ["Let's start."], whenBusy: "steer", requestId: uuidv7() }, ctx);
	});
	return session;
}

/** What the lesson's conversation holds, as JSON: enough to look for words in. */
const transcript = (session: SessionId) =>
	asOwner(async (ctx) => {
		const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
		const [row] = (await until(things.list, (l) => l.rows.length > 0, within("the agent", ctx))).rows;
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
		const main = (await until(agent.main, (key) => key !== null, within("its conversation", ctx)))!;
		const feed = withTicks(await ctx.get(AgentConversation, { session, conversation: main }), "read")!;
		return JSON.stringify((await feed.entries({ limit: 50, order: "ascending" }, ctx)).items);
	});

it("starts empty, with what the person asked for", async () => {
	const made = await record(() => true);
	assert.deepEqual([made.topic, made.goal, made.target, made.skills], ["Rust", "Write a CLI", 4, []]);
});

it("is written by the lesson's tutor, through the rules", async () => {
	const session = await lesson([
		callAnswer("course_map", {
			branches: [{ name: "Ownership", about: "" }],
			add: [{ name: "Moves", about: "" }],
		}),
		// Refused: no diagnostic yet. The run goes on, so the model was told.
		callAnswer("course_place", { levels: [{ skill: "s2", level: 3 }] }),
		callAnswer("course_check", {
			skill: "s2",
			kind: "predict",
			tests: 2,
			question: "What does this print?",
			answer: "It won't compile",
			result: "pass",
			unprompted: true,
		}),
		"What happens to `a` after `let b = a`?",
	]);
	const course = await record((checks) => checks === 1);
	assert.equal(course.branches[0]?.phase, "diagnostic");
	assert.deepEqual([course.skills[0]?.level, course.checks[0]?.lesson], [0, session]);
	const said = await transcript(session);
	assert.match(said, /ask at least 3 before placing above 1/, "a refusal says why");
	assert.match(said, /Ask ONE question/, "the tutor is told how to teach");
	assert.match(said, /Goal: Write a CLI/, "and what the record says");
});

it("names a course's folder after its topic", () => {
	assert.equal(folderName(" C++ & Rust!"), "c-rust");
	assert.equal(folderName("Éclairage"), "eclairage");
	assert.equal(folderName("../../etc"), "etc");
	assert.equal(folderName("☃"), "course");
});
