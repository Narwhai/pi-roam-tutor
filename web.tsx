import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, MenuBookIcon, NeurologyIcon, thingPage, workspacePage } from "@earendil-works/pi-roam/v1/web";
import { Tutor } from "./app.tsx";
import { Course, MapView, RecordKind, TutorApp } from "./contract.ts";
import { messages } from "./messages.ts";
import { RecordScreen } from "./skill-map.tsx";

export default defineFacet((_host, self) => {
	appView(self, { id: TutorApp, title: messages.message("app"), icon: NeurologyIcon, component: Tutor });
	workspacePage(self, Course, { title: messages.message("course"), icon: MenuBookIcon });
	thingPage(self, RecordKind, {
		title: messages.message("record"),
		icon: NeurologyIcon,
		views: [
			{
				id: MapView,
				title: messages.message("map"),
				area: "main",
				component: RecordScreen,
				read: ["course"],
			},
		],
	});
	self.contribute(Translations, messages.translations);
});
