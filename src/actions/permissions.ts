import streamDeck from "@elgato/streamdeck";

import { getBackend } from "../platform";

const logger = streamDeck.logger.createScope("Permissions");

/**
 * Opens the OS settings page where Stream Deck is allowed to control other
 * apps, for the Property Inspector's button. Shared by every action, since the
 * permission is Stream Deck's rather than any one key's.
 */
export async function openPermissionSettings(): Promise<void> {
	try {
		await getBackend().openPermissionSettings();
	} catch (e) {
		logger.error(`Could not open the permission settings: ${e instanceof Error ? e.message : String(e)}`);
	}
}
