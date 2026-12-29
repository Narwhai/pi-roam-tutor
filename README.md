# Tutor

Learn a topic or a skill with a Socratic tutor: it asks, you reason. Open **Switch app → Tutor**, name what you want to learn, and start the first lesson. It works for things you can run (Rust, OCaml) and for judgement (design, architecture).

## How a course goes

1. **Map.** The tutor splits the topic into skills you can be tested on. A broad topic gets branches, opened one at a time.
2. **Finding your level.** 3 to 5 questions, nothing taught yet. It can place you at level 3 at most; the rest is earned.
3. **Lessons.** One question at a time. A wrong answer gets a narrower question, not the solution. Programming exercises happen in the course's folder, where the tutor runs what you wrote; design and architecture are taught through cases, trade-offs and critique.
4. **Final assessment** of a branch, once every skill in it is at your target: each skill again, and one problem that joins them.

Make a new lesson whenever you like. Every lesson is a session of its own and starts from the course's record, so nothing depends on a long conversation.

## Levels

0 unaware · 1 heard of it · 2 follows along · 3 with help · 4 independent · 5 can teach it. The line under a notch marks your target.

The tutor reports each question and how you did; `rules.ts` decides the level:

- Up: two different questions right at that level, at least one unprompted. An answer right after a miss on the same skill is not unprompted. Level 5 also needs an edge case and teaching the idea back.
- Down: one level, when you get something wrong that your level says you can do. Earlier evidence stops counting.
- Partly right, or asking to be told, raises nothing.

Press a skill to see every question, your answer and what the next level needs. The grading of each answer is still the model's judgement, so read it there if a level looks wrong.

**Reviews** come due after 1, 3, 7, 16, 35 and 90 days, longer each time you pass from memory. They start the next lesson. Nothing notifies you.

## In a lesson

**Harder**, **Easier**, **Just tell me** and **End lesson** send those words for you; you can also type them. End lesson leaves a note for the next one. **Open in Coding** shows the same session with its files, terminals and settings.

## What is kept

A course is a place in Global holding its lessons and one learning record: the 30 newest answers per skill, 50 lesson notes, misconceptions. Removing a skill deletes its answers. **Copy progress as text** gives the map to paste elsewhere. A folder you name must exist; without one, a new one is made in `~/Learning`. Deleting a course leaves its folder.

## Develop

Needs Node 26 (Pi's own works).

```sh
npm run format
npm run check
npm test                                # the rules, and a lesson on a real server with a scripted model
CHROMIUM_BIN=… npm run test:browser     # the app, screenshots in /tmp/pi-roam-shots
```

`teaching.ts` is what the tutor is told; `rules.ts` what it can't talk its way around.
