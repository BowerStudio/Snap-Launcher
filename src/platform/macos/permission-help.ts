import type { PermissionProblem } from "../types";
import { jsLiteral, wrapScript } from "./scripts";

/** How long the dialog waits for an answer before closing itself. */
export const PERMISSION_HELP_TIMEOUT_SECONDS = 300;

/** The dialog's buttons. Open Settings is the default, Not Now cancels. */
export const OPEN_SETTINGS_BUTTON = "Open Settings";
export const NOT_NOW_BUTTON = "Not Now";

/**
 * The words of the dialog for a permission problem: a one-line heading and
 * numbered steps that end with the key being pressed again.
 *
 * macOS gives an app no way to add itself to these lists, so the steps are the
 * whole remedy. They name the app wherever it is known, since the app is what
 * the user has to pick.
 */
export function permissionHelpText(problem: PermissionProblem): { heading: string; steps: string } {
	const app = problem.app;
	const appWindow = app ? `${app}'s window` : "other apps' windows";

	if (!problem.perApp) {
		return {
			heading: "Allow Stream Deck to arrange your windows",
			steps: [
				`Snap Launcher can't move ${appWindow} because Stream Deck doesn't have Accessibility permission.`,
				"",
				"1. Click Open Settings.",
				"2. Under Accessibility, turn on Elgato Stream Deck. If it isn't listed, click + and choose it from Applications.",
				"3. Press the key again.",
			].join("\n"),
		};
	}

	if (problem.kind === "app" && app) {
		return {
			heading: `Allow Stream Deck to control ${app}`,
			steps: [
				`Snap Launcher can't move ${appWindow} because Stream Deck isn't allowed to control ${app} yet.`,
				"",
				"1. Click Open Settings.",
				"2. Click ⓘ next to Elgato Stream Deck.",
				`3. Click +, choose ${app}, set it to Always, and click Done.`,
				"4. Press the key again.",
			].join("\n"),
		};
	}

	if (problem.kind === "app") {
		return {
			heading: "Allow Stream Deck to control this app",
			steps: [
				"Snap Launcher can't move this app's window because Stream Deck isn't allowed to control it yet.",
				"",
				"1. Click Open Settings.",
				"2. Click ⓘ next to Elgato Stream Deck.",
				"3. Click +, choose the app, set it to Always, and click Done.",
				"4. Press the key again.",
			].join("\n"),
		};
	}

	const addApps = app ? `add ${app}, and set it to Always` : "add the apps your keys arrange, and set each to Always";
	return {
		heading: "Allow Stream Deck to arrange your apps",
		steps: [
			`Snap Launcher can't move ${appWindow} because Stream Deck isn't allowed to control other apps. macOS asks you to add it yourself:`,
			"",
			"1. Click Open Settings.",
			"2. Under System & App Protection Override, click + and choose Elgato Stream Deck from Applications.",
			`3. When asked, click Choose Apps, ${addApps}.`,
			"4. Press the key again.",
			"",
			"Add any other apps your keys arrange the same way.",
		].join("\n"),
	};
}

/**
 * The macOS dialog: a JXA script that shows the steps and reports which button
 * was clicked, as { outcome: "open" | "dismissed" | "systemAsking" }.
 *
 * An app set to Ask First is refused like one that isn't listed, but macOS
 * also puts up its own question about it a moment later. Two dialogs about the
 * same thing would only confuse, so for a refused app the script first waits
 * briefly for that question and stands down if it appears.
 *
 * The dialog is osascript's own, so it needs no permission to show. It carries
 * Stream Deck's icon, since Stream Deck is what is being given permission.
 */
export function buildPermissionHelpScript(problem: PermissionProblem): string {
	const { heading, steps } = permissionHelpText(problem);
	return wrapScript(
		`
        var problem = ${jsLiteral(problem)};
        if (problem.kind === 'app' && waitForSystemQuestion(1500)) return { outcome: 'systemAsking' };

        var app = Application.currentApplication();
        app.includeStandardAdditions = true;
        try { app.activate(); } catch (e) { /* the dialog still shows */ }

        var options = {
            withTitle: 'Snap Launcher',
            buttons: [${jsLiteral(NOT_NOW_BUTTON)}, ${jsLiteral(OPEN_SETTINGS_BUTTON)}],
            defaultButton: ${jsLiteral(OPEN_SETTINGS_BUTTON)},
            cancelButton: ${jsLiteral(NOT_NOW_BUTTON)},
            givingUpAfter: ${PERMISSION_HELP_TIMEOUT_SECONDS}
        };
        var icon = streamDeckIcon();
        options.withIcon = icon ? Path(icon) : 'caution';

        try {
            var reply = app.displayDialog(${jsLiteral(`${heading}\n\n${steps}`)}, options);
            if (reply.gaveUp) return { outcome: 'dismissed' };
            return { outcome: reply.buttonReturned === ${jsLiteral(OPEN_SETTINGS_BUTTON)} ? 'open' : 'dismissed' };
        } catch (e) {
            // -128: the cancel button, Not Now.
            if (Number(e.errorNumber) === -128) return { outcome: 'dismissed' };
            throw e;
        }
`,
		PERMISSION_HELP_HELPERS,
	);
}

const PERMISSION_HELP_HELPERS = `
/**
 * Whether macOS's own permission question is on screen, polled for up to ms
 * milliseconds. It is a window of universalAccessAuthWarn; window owners are
 * readable without Screen Recording, unlike window titles. Menu bar and
 * status-level windows (layer 25 and up) are ignored, so the indicator that
 * an app is being controlled is never mistaken for the question.
 */
function waitForSystemQuestion(ms) {
    var deadline = Date.now() + ms;
    for (;;) {
        if (systemQuestionShowing()) return true;
        if (Date.now() >= deadline) return false;
        sleepMs(250);
    }
}

function systemQuestionShowing() {
    try {
        var agents = $.NSRunningApplication.runningApplicationsWithBundleIdentifier('com.apple.accessibility.universalAccessAuthWarn');
        var count = Number(agents.count);
        if (!count) return false;
        var pids = {};
        for (var i = 0; i < count; i++) pids[agents.objectAtIndex(i).processIdentifier] = true;

        var windows = ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, 0));
        for (var w = 0; w < Number(windows.count); w++) {
            var info = windows.objectAtIndex(w);
            var owner = ObjC.unwrap(info.objectForKey('kCGWindowOwnerPID'));
            var layer = Number(ObjC.unwrap(info.objectForKey('kCGWindowLayer')));
            if (pids[owner] && layer < 25) return true;
        }
    } catch (e) {
        /* can't tell: show the dialog */
    }
    return false;
}

/** Stream Deck's app icon, or '' when it can't be found. */
function streamDeckIcon() {
    try {
        var url = $.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier('com.elgato.StreamDeck');
        if (!url || url.isNil()) return '';
        var icon = ObjC.unwrap(url.path) + '/Contents/Resources/AppIcon.icns';
        return $.NSFileManager.defaultManager.fileExistsAtPath(icon) ? icon : '';
    } catch (e) {
        return '';
    }
}
`;
