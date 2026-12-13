import type { CloseConfig, LaunchConfig, SteamTarget } from "../types";

/**
 * The message shown whenever Accessibility has not been granted. It names the
 * exact place to grant it because there is no way to request it
 * programmatically without presenting a dialog, which these scripts must never
 * do — the message is the entire remedy.
 */
export const ACCESSIBILITY_MESSAGE =
	"Stream Deck needs Accessibility access to control windows. Grant it in System Settings → Privacy & Security → Accessibility, then press the key again.";

/**
 * The same remedy from macOS 27.3 on, where the permission moved out of
 * Accessibility into System & App Protection Override and is granted app by
 * app. Stream Deck is not listed there until the user adds it — macOS 27 no
 * longer lets an app raise the request itself — so the message says to.
 */
export const OVERRIDE_MESSAGE =
	"Stream Deck needs permission to control other apps. In System Settings → Privacy & Security → System & App Protection Override, click +, add Elgato Stream Deck, then add the apps it should arrange. Then press the key again.";

/**
 * From macOS 27.3 on, Stream Deck can hold the permission for some apps and
 * not others. An app left out of its list refuses every window read, which is
 * indistinguishable from having no windows unless it is reported as itself.
 *
 * An app set to Ask First refuses the same way: macOS shows its question
 * while the read has already failed, so allowing it only helps the next press.
 * Always is what makes a key work on the first press every time.
 *
 * {app} is replaced with the app's name.
 */
export const APP_NOT_ALLOWED_MESSAGE =
	"Stream Deck isn't allowed to control {app}. If macOS just asked, allow it and press the key again. Otherwise, in System Settings → Privacy & Security → System & App Protection Override, click ⓘ next to Elgato Stream Deck and add {app}, set to Always.";

/**
 * Embeds a value as a JavaScript literal. JSON.stringify already escapes
 * quotes, backslashes, and control characters; U+2028/U+2029 are legal inside
 * JSON strings but were historically illegal in JS source, so they are escaped
 * too. Non-ASCII window titles pass through as UTF-8, which is how the script
 * file is written.
 */
export function jsLiteral(value: unknown): string {
	return JSON.stringify(value)
		.replace(/\u2028/g, "\\u2028")
		.replace(/\u2029/g, "\\u2029");
}

/**
 * Embeds the config the way psConfig does for PowerShell, plus the resolved
 * Steam target when the key launches a game.
 *
 * Both are assignments to globals the prolog declares, never declarations of
 * their own: this runs inside the script body's function, and the helpers that
 * read the config are top-level functions, which a var here would be local to
 * the body and invisible to.
 */
export function jsConfig(config: LaunchConfig | CloseConfig, steam?: SteamTarget | null): string {
	const target = steam ? `STEAM = ${jsLiteral(steam)};\n` : "";
	return `CFG = ${jsLiteral(config)};\n${target}`;
}

/**
 * Shared prolog for every macOS script.
 *
 * Two rules hold throughout, and both are about permissions rather than
 * capability:
 *
 * - Applications are launched with /usr/bin/open, never by scripting them.
 * - Windows are controlled only through System Events.
 *
 * Sending an Apple Event to a specific application triggers a per-application
 * TCC prompt ("Stream Deck wants to control Slack") for every app a user ever
 * puts on a key. Going through System Events means one Accessibility grant
 * covers everything.
 */
export const PROLOG = `
ObjC.import('AppKit');
ObjC.import('ApplicationServices');
ObjC.import('CoreGraphics');

/**
 * The resolved Steam game when the key launches one, otherwise null. Declared
 * here rather than by jsConfig so that every script — including the ones with
 * no config at all — can test it without a typeof guard.
 */
var STEAM = null;

/**
 * The key's settings, set by jsConfig at the top of the script body. Declared
 * here so the top-level helpers that read it can see it; null in the scripts
 * that embed no config.
 */
var CFG = null;

/** Fails the whole script; the top-level catch turns this into the error JSON. */
function fail(message) {
    throw new Error(message);
}

/**
 * Whether this Mac grants window control app by app: from macOS 27.3 the
 * permission lives in System & App Protection Override rather than
 * Accessibility, and holding it for one app says nothing about the others.
 */
function perAppPermission() {
    try {
        return !!$.NSProcessInfo.processInfo.isOperatingSystemAtLeastVersion({ majorVersion: 27, minorVersion: 3, patchVersion: 0 });
    } catch (e) {
        return false;
    }
}

/** Where to grant the permission, in the words of this Mac's System Settings. */
function permissionMessage() {
    return perAppPermission() ? ${jsLiteral(OVERRIDE_MESSAGE)} : ${jsLiteral(ACCESSIBILITY_MESSAGE)};
}

/**
 * Gate for anything touching System Events. Deliberately uses the
 * non-prompting check: AXIsProcessTrustedWithOptions would present a dialog,
 * and it would prompt on behalf of the Stream Deck host rather than the
 * plugin. Checked per run, so granting the permission takes effect on the
 * next key press without a restart.
 *
 * On macOS 27.3 and later this passes as soon as Stream Deck may control any
 * app at all; whether it may control the one at hand is only known when its
 * windows are read, which is what isAccessRefused is for.
 */
function assertTrusted() {
    if (!$.AXIsProcessTrusted()) failPermission(permissionMessage(), 'none', configuredAppName());
}

/**
 * Fails the script for want of permission, carrying what the plugin needs to
 * help: whether Stream Deck may control no apps at all ("none") or just not
 * this one ("app"), the app's name, and which kind of permission this Mac
 * uses. The top-level catch passes it on as the result's permission field.
 */
function failPermission(message, kind, appName) {
    var e = new Error(message);
    e.permission = { kind: kind, app: appName || '', perApp: perAppPermission() };
    throw e;
}

/**
 * The name of the app the key is for, for a permission failure raised before
 * any of its windows were looked at. Best effort: an app that can't be found
 * just goes unnamed.
 */
function configuredAppName() {
    try {
        if (!CFG || !CFG.appPath) return '';
        var path = String(CFG.appPath);
        var match = /^bundle:(.+)$/.exec(path);
        if (match) {
            var url = $.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier(match[1]);
            if (!url || url.isNil()) return '';
            path = ObjC.unwrap(url.path);
        }
        if (!/\\.app\\/?$/i.test(path)) return '';
        return ObjC.unwrap($.NSFileManager.defaultManager.displayNameAtPath(path)).replace(/\\.app$/i, '');
    } catch (e) {
        return '';
    }
}

/**
 * Whether an error is macOS refusing window access (kAXErrorAPIDisabled,
 * which System Events reports as "not allowed assistive access"), rather than
 * an app that simply has no windows to give.
 */
function isAccessRefused(e) {
    if (!e) return false;
    if (Number(e.errorNumber) === -25211) return true;
    return /assistive access/i.test(errorMessage(e));
}

/** The failure for an app macOS will not let Stream Deck control. */
function appNotAllowedMessage(appName) {
    if (!perAppPermission()) return permissionMessage();
    return ${jsLiteral(APP_NOT_ALLOWED_MESSAGE)}.split('{app}').join(appName || 'this app');
}

function systemEvents() {
    return Application('System Events');
}

function sleepMs(ms) {
    $.NSThread.sleepForTimeInterval(ms / 1000);
}

/**
 * Runs a program with an explicit argument vector — no shell, so nothing in a
 * path or an argument can be interpreted. Returns the exit status.
 */
function runTool(launchPath, args) {
    var task = $.NSTask.alloc.init;
    task.launchPath = launchPath;
    task.arguments = args;
    task.standardOutput = $.NSFileHandle.fileHandleWithNullDevice;
    task.standardError = $.NSFileHandle.fileHandleWithNullDevice;
    task.launch;
    task.waitUntilExit;
    return task.terminationStatus;
}

function toStr(nsString) {
    return nsString && !nsString.isNil() ? ObjC.unwrap(nsString) : '';
}

/** Message of anything thrown, whether an Error, an NSError, or a bare string. */
function errorMessage(e) {
    if (e === null || e === undefined) return 'Unknown error.';
    if (typeof e === 'string') return e;
    if (e.message) return String(e.message);
    return String(e);
}
`;

/**
 * Wraps a script body so it emits exactly one JSON line whether it succeeds or
 * throws. osascript prints the value of the final expression, so the IIFE's
 * return value is the entire output contract.
 *
 * `body` must be a JavaScript statement sequence that returns the result object.
 * `helpers` is additional top-level source placed after the prolog — it must go
 * there, not before it, because helper code touching `$.NSWorkspace` and the
 * like depends on the prolog's ObjC.import having already run.
 */
export function wrapScript(body: string, helpers = ""): string {
	return `${PROLOG}
${helpers}
(function () {
    try {
        return JSON.stringify((function () {
${body}
        })());
    } catch (e) {
        var failure = { ok: false, error: errorMessage(e) };
        if (e && e.permission) failure.permission = e.permission;
        return JSON.stringify(failure);
    }
})();
`;
}
