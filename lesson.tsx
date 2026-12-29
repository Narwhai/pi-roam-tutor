// A lesson: Pi's own transcript and composer, the skill map beside it, and the learner's standing requests as buttons.
import { nullable, obj, type SessionId, str, uuidv7, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { AgentConversation, SessionPresence } from "@earendil-works/pi-roam/v1/sessions";
import { ErrorLine, plugin, useAction, useHeld, useNarrowViewport, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import {
	AttachDrop,
	type Quote,
	SessionComposer,
	type SessionComposerHandle,
	Transcript,
	TranscriptDock,
	useMarkRead,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRecord } from "./record.ts";
import { Meter, SkillMap } from "./skill-map.tsx";
import styles from "./tutor.module.css";

const NONE = [] as const;
/** The lesson just made on this device and the words that open it, until they are sent. */
export const Kickoff = plugin("roman.tutor").pageSlot<{ session: string; text: string } | null>("kickoff", {
	initial: null,
	stored: { version: 1, schema: nullable(obj({ session: str(), text: str() })) },
});
const ASKS = [
	["Harder", "Harder, please."],
	["Easier", "Easier, please."],
	["Just tell me", "Just tell me the answer to this one."],
	["End lesson", "Let's end the lesson here."],
] as const;

export function Lesson({ session, course }: { readonly session: SessionId; readonly course: WorkspaceId }) {
	useHeld(SessionPresence, { session }, NONE);
	const conversation = useMainConversation(session);
	const main = conversation.kind === "ready" ? conversation.main : undefined;
	const feed = useHeld(AgentConversation, main === undefined ? undefined : { session, conversation: main }, NONE);
	const send = feed.kind === "ready" ? feed.held.can.send : undefined;
	const action = useAction(feed.kind === "ready" ? feed.held : undefined);
	const { run } = action;
	const record = useRecord(course);
	const [kickoff, setKickoff] = usePageSlot(Kickoff);
	const composer = useRef<SessionComposerHandle>(null);
	const quote = useCallback((q: Quote) => composer.current?.quote(q), []);
	const pick = useCallback(() => composer.current?.pickModel(), []);
	const { onShown, error } = useMarkRead(session);
	const narrow = useNarrowViewport();
	const [showMap, setShowMap] = useState(false);

	// One id per lesson: sent twice (a reload, a second tab), it is taken once.
	useEffect(() => {
		if (send === undefined || kickoff?.session !== session) return;
		void run((ctx) =>
			send.submit({ parts: [kickoff.text], whenBusy: "followUp", requestId: `tutor-start-${session}` }, ctx),
		).then((sent) => {
			if (sent.kind === "done") setKickoff(null);
		});
	}, [send, kickoff, session, run, setKickoff]);

	const state = conversation.kind === "ready" ? feed : conversation;
	const failed =
		state.kind === "failed" ? state.error : state.kind === "unavailable" ? "This lesson isn't available." : error;
	const data = record.kind === "ready" ? record.held.data.course : undefined;
	return (
		<div className={styles.lesson}>
			<AttachDrop to={composer}>
				<div className={styles.chat}>
					<ErrorLine text={failed ?? action.error} />
					<Transcript
						key={main}
						session={session}
						conversation={main}
						onShown={onShown}
						{...(send === undefined ? {} : { onQuote: quote, onPickModel: pick })}
					/>
					{send !== undefined && main !== undefined && (
						<TranscriptDock>
							<div className={styles.asks}>
								{ASKS.map(([label, text]) => (
									<button
										key={label}
										type="button"
										disabled={action.pending}
										onClick={() =>
											void run((ctx) =>
												send.submit({ parts: [text], whenBusy: "steer", requestId: uuidv7() }, ctx),
											)
										}
									>
										{label}
									</button>
								))}
								{narrow && (
									<button type="button" aria-expanded={showMap} onClick={() => setShowMap(!showMap)}>
										Skill map
									</button>
								)}
							</div>
							<SessionComposer ref={composer} session={session} conversation={main} />
						</TranscriptDock>
					)}
				</div>
			</AttachDrop>
			{data !== undefined && (!narrow || showMap) && (
				<aside className={styles.rail} aria-label="Skill map">
					<div className={styles.titled}>
						<h2>Skill map</h2>
						{data.skills.length > 0 && <Meter course={data} />}
						{narrow && (
							<button type="button" className={styles.text} onClick={() => setShowMap(false)}>
								Close
							</button>
						)}
					</div>
					<SkillMap course={data} />
				</aside>
			)}
		</div>
	);
}
