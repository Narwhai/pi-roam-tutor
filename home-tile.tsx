// Tutor's tile on Home: it opens the app at the reader's courses.

import { homePath, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { HomeTileProps, PixelGlyph } from "@earendil-works/pi-roam/v1/web/home";
import { useLayoutEffect } from "react";
import { TutorApp } from "./contract.ts";
import { messages } from "./messages.ts";

/** A graduation cap, on the brand's pixel grid. */
const CAP: PixelGlyph = {
	columns: 9,
	cells: [
		[0, 4, "coral"],
		[1, 2, "coral"],
		[1, 3, "coral"],
		[1, 4, "coral"],
		[1, 5, "coral"],
		[1, 6, "coral"],
		[2, 0, "coral"],
		[2, 1, "coral"],
		[2, 2, "coral"],
		[2, 3, "coral"],
		[2, 4, "coral"],
		[2, 5, "coral"],
		[2, 6, "coral"],
		[2, 7, "coral"],
		[2, 8, "coral"],
		[3, 2, "blue"],
		[3, 3, "blue"],
		[3, 4, "blue"],
		[3, 5, "blue"],
		[3, 6, "blue"],
		[3, 8, "yellow"],
		[4, 2, "blue"],
		[4, 3, "blue"],
		[4, 4, "blue"],
		[4, 5, "blue"],
		[4, 6, "blue"],
		[4, 8, "yellow"],
	],
};

/** Tells Home the tile before the page paints; it draws nothing itself. */
export function TutorTile({ onTile }: HomeTileProps) {
	const { t } = useMessages(messages);
	const title = t("app");
	useLayoutEffect(() => {
		onTile({ title, glyph: CAP, path: homePath([], TutorApp) });
	}, [onTile, title]);
	return null;
}
