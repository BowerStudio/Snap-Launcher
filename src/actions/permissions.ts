import streamDeck from "@elgato/streamdeck";

import { PermissionGate } from "../permission-gate";
import { getBackend } from "../platform";
import type { PermissionProblem } from "../platform/types";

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

/** One gate for the whole plugin: the permission is Stream Deck's, not a key's. */
const gate = new PermissionGate((problem) => getBackend().showPermissionHelp(problem));

/**
 * After a press failed for want of permission, explains how to grant it in a
 * dialog with a button to the right settings page. Returns at once: the dialog
 * waits for the user, and the key's own alert and Status must not wait for it.
 * Does nothing when the failure had another cause.
 */
export function offerPermissionHelp(problem: PermissionProblem | undefined): void {
	if (!problem) return;
	gate.offer(problem).then(
		(outcome) => logger.info(`Permission help for ${problem.kind} "${problem.app}": ${outcome}`),
		(e) => logger.error(`Could not show the permission help: ${e instanceof Error ? e.message : String(e)}`),
	);
}
