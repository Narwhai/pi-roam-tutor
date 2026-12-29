import { tutorPlugin } from "./plugin.ts";

/** What Pi itself shows of the plugin: titles and the ticks' labels. The app's own words are in its views. */
export const messages = tutorPlugin.messages({
	en: {
		app: "Tutor",
		course: "Course",
		record: "Learning record",
		map: "Skill map",
		tickRead: "Read",
		tickTeach: "Teach",
		tickEdit: "Edit",
	},
});
