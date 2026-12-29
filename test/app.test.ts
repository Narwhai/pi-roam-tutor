// The app in a real browser: a person makes a course, starts its first lesson, and sees the map the tutor drew and
// what each level rests on, on a desktop and a phone, light and dark. Set PI_ROAM_SHOTS to keep the screenshots.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	callsAnswer,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const has = (text: string) => `document.body.innerText.includes(${JSON.stringify(text)})`;
const press = (text: string) =>
	`(() => { const b = [...document.querySelectorAll("button, a")].find((e) => e.innerText.startsWith(${JSON.stringify(text)}) && !e.disabled); b?.click(); return b !== undefined; })()`;
const check = (skill: string, more: object = {}) => ({
	tool: "course_check",
	args: { skill, kind: "predict", tests: 3, question: "", answer: "", result: "pass", unprompted: true, ...more },
});

it("makes a course, teaches a first lesson and shows what each level rests on", { skip: BROWSER_SKIP }, async () => {
	const folder = await mkdtemp(join(tmpdir(), "tutor-app-"));
	const page = await openPage(
		{ plugins: [ROOT, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, colorScheme: "light" },
		context,
	);
	const { browser, server } = page;
	const shot = (name: string) => browser.screenshot(join(SHOTS, `tutor-${name}.png`));
	try {
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const questions = [
			check("s3", {
				question: "What happens to `a` after `let b = a` when `a` is a String?",
				answer: "It is moved, so using `a` again won't compile.",
			}),
			check("s4", {
				question: "Can you hold a `&mut` while a `&` is alive?",
				answer: "Yes, if they are in different scopes",
				result: "partial",
			}),
			check("s5", { question: "What does `'a` in `fn f<'a>(x: &'a str)` say?", answer: "No idea", result: "fail" }),
		];
		await testModelProvider(
			server,
			{
				workspace: pi,
				by: page.as,
				script: [
					callAnswer("course_map", {
						branches: [
							{ name: "Ownership", about: "" },
							{ name: "Traits and generics", about: "" },
						],
						open: "Ownership",
						add: [
							{ name: "Predict when a value is moved", about: "Moves, copies and what drop does." },
							{ name: "Choose between borrows", about: "Shared and exclusive references." },
							{ name: "Read lifetime annotations", about: "What a signature promises." },
						],
					}),
					callsAnswer(questions),
					callAnswer("course_place", {
						levels: [
							{ skill: "s3", level: 3 },
							{ skill: "s4", level: 1 },
							{ skill: "s5", level: 0 },
						],
					}),
					callsAnswer([
						check("s3", {
							tests: 4,
							question: "Why can `i32` be used after `let b = a`?",
							answer: "It is Copy: the bits are all there is.",
						}),
						check("s3", { tests: 4, question: "Fix this loop without cloning.", answer: "Iterate over &items." }),
						check("s4", {
							question: "Which line fails here, and why?",
							answer: "The push, because of the borrow.",
							result: "fail",
							misconception: "Scopes, not uses, end a borrow",
						}),
					]),
					"You place moves well. Here is a function that pushes to a Vec while a reference to its first element is alive. What exactly could go wrong at run time if the compiler allowed it?",
				],
			},
			context,
		);
		await page.open("/?app=roman.tutor.app");
		await browser.wait(has("What do you want to learn?"));
		await shot("new-light");
		await browser.type("input[name=topic]", "Rust");
		await browser.type("textarea[name=goal]", "Write a small CLI without fighting the borrow checker");
		await browser.type("input[name=folder]", folder);
		await browser.wait(press("Make course"));
		await browser.wait(has("The tutor draws your map"));
		await shot("course-empty");
		await browser.wait(press("Start first lesson"));
		await browser.wait(has("What exactly could go wrong"));
		await browser.wait(`document.querySelector('[aria-label="Level 4 of 5, Independent"]') !== null`);
		await shot("lesson-light");
		await browser.wait(press("Predict when a value is moved"));
		await browser.wait(has("Iterate over &items."));
		await shot("evidence");
		await browser.colorScheme("dark");
		await browser.wait(press("Rust"));
		await browser.wait(has("Continue Lesson 1"));
		await shot("course-dark");
		await browser.wait(press("Choose between borrows"));
		await browser.wait(has("Scopes, not uses, end a borrow"));
		await shot("course-evidence-dark");
		await browser.size(PHONE);
		await shot("course-phone");
		await browser.wait(press("Continue Lesson 1"));
		await browser.wait(has("Just tell me"));
		await shot("lesson-phone");
		await browser.wait(press("Skill map"));
		await browser.wait(has("Traits and generics"));
		await shot("map-phone");
		await browser.wait(press("Close"));
		await browser.wait(press("Courses"));
		await browser.wait(has("New course"));
		await shot("shelf-phone");
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});

it("opens on the courses when switched to from a session outside any course", { skip: BROWSER_SKIP }, async () => {
	const page = await openPage({ plugins: [ROOT], as: owner, viewport: PHONE, colorScheme: "dark" }, context);
	const { browser, server } = page;
	try {
		const [pi, session] = await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const by = { kind: "person", person: page.as.person } as const;
			const pi = await things.pi({}, ctx);
			const input = { workspace: pi, name: "Some chat", input: {}, by };
			return [pi, (await makeWorkspace(things, SessionWorkspace, input, ctx)).workspace] as const;
		}, context);
		await page.open(`/w/${pi}/${session}?app=roman.tutor.app`);
		await browser.wait(`${has("What do you want to learn?")} || ${has("can't show")}`);
		await browser.screenshot(join(SHOTS, "tutor-from-session-phone.png"));
		assert.equal(await browser.evaluate(has("can't show")), false);
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});
