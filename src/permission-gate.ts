import type { PermissionHelpOutcome, PermissionProblem } from "./platform/types";

/** How long Not Now quiets the help for the same problem. */
export const SNOOZE_MS = 10 * 60 * 1000;

/**
 * Decides when the permission help may be shown, so a failing key doesn't
 * raise a dialog on every press.
 *
 * - Only one dialog at a time: presses while one is open add nothing.
 * - Not Now, or letting it time out, quiets the same problem for SNOOZE_MS.
 *   The key still shows its alert and the Status line still says why.
 * - Open Settings quiets nothing: if the next press still fails, the user
 *   probably needs the steps again.
 *
 * "Stream Deck may control no apps" is one problem whichever key hit it,
 * since a single fix covers every key. "Stream Deck may not control this
 * app" is one problem per app.
 */
export class PermissionGate {
	private showing = false;
	private readonly snoozedUntil = new Map<string, number>();
	private readonly show: (problem: PermissionProblem) => Promise<PermissionHelpOutcome>;
	private readonly now: () => number;

	/**
	 * @param show shows the help and reports what came of it.
	 * @param now the clock, for tests.
	 */
	constructor(show: (problem: PermissionProblem) => Promise<PermissionHelpOutcome>, now: () => number = Date.now) {
		this.show = show;
		this.now = now;
	}

	async offer(problem: PermissionProblem): Promise<PermissionHelpOutcome> {
		const key = PermissionGate.keyFor(problem);
		if (this.showing || (this.snoozedUntil.get(key) ?? 0) > this.now()) return "suppressed";

		this.showing = true;
		try {
			const outcome = await this.show(problem);
			if (outcome === "dismissed") this.snoozedUntil.set(key, this.now() + SNOOZE_MS);
			else this.snoozedUntil.delete(key);
			return outcome;
		} finally {
			this.showing = false;
		}
	}

	private static keyFor(problem: PermissionProblem): string {
		return problem.kind === "none" ? "none" : `app:${problem.app.toLowerCase()}`;
	}
}
