import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

import {
	ZONE_HELPERS,
	buildCaptureScript,
	buildCloseScript,
	buildLaunchScript,
} from "../src/platform/macos/windows.ts";
import { parseLastJsonLine } from "../src/platform/macos/osascript.ts";
import {
	ACCESSIBILITY_MESSAGE,
	APP_NOT_ALLOWED_MESSAGE,
	OVERRIDE_MESSAGE,
	PROLOG,
	jsConfig,
} from "../src/platform/macos/scripts.ts";
import type {
	CaptureResult,
	CloseConfig,
	CloseResult,
	LaunchConfig,
	LaunchResult,
	SteamTarget,
} from "../src/platform/types.ts";

const launch = (over: Partial<LaunchConfig> = {}): LaunchConfig => ({
	appPath: "bundle:com.tinyspeck.slackmacgap",
	launchArgs: "",
	titleFilter: "",
	processName: "",
	focusIfRunning: true,
	positionMode: "zone",
	monitorId: "primary",
	zone: "left",
	waitSeconds: 10,
	x: 0,
	y: 0,
	width: 0,
	height: 0,
	centreOnDisplay: false,
	virtualDesktop: "",
	...over,
});

const close = (over: Partial<CloseConfig> = {}): CloseConfig => ({
	appPath: "bundle:com.tinyspeck.slackmacgap",
	titleFilter: "",
	processName: "",
	closeMode: "close",
	waitSeconds: 5,
	...over,
});

const steamGame = (over: Partial<SteamTarget> = {}): SteamTarget => ({
	appId: "1361210",
	name: "Warhammer 40,000: Darktide",
	installDir: "/Users/x/Library/Application Support/Steam/steamapps/common/Darktide",
	launchUrl: "steam://rungameid/1361210",
	...over,
});

const steamLaunch = (over: Partial<LaunchConfig> = {}): LaunchConfig => launch({ appPath: "steam:1361210", ...over });

/* ------------------------------- zone geometry ----------------------------- */

type ZoneRect = { x: number; y: number; width: number; height: number };
type ZoneCase = {
	name: string;
	workArea: { left: number; top: number; width: number; height: number };
	zones: Record<string, ZoneRect>;
};

const zoneCases: ZoneCase[] = JSON.parse(
	readFileSync(new URL("./fixtures/zone-cases.json", import.meta.url), "utf8"),
).cases;

/** The JXA zone math is pure arithmetic, so it runs and is verified here. */
function jxaZoneRect(left: number, top: number, width: number, height: number, zone: string): ZoneRect {
	const sandbox = { Math, result: null as unknown };
	vm.runInNewContext(
		`${ZONE_HELPERS}\nresult = zoneRect(${left}, ${top}, ${width}, ${height}, ${JSON.stringify(zone)});`,
		sandbox,
	);
	return JSON.parse(JSON.stringify(sandbox.result)) as ZoneRect;
}

for (const zoneCase of zoneCases) {
	test(`macOS zone geometry matches the shared contract: ${zoneCase.name}`, () => {
		const { left, top, width, height } = zoneCase.workArea;
		for (const [zone, expected] of Object.entries(zoneCase.zones)) {
			assert.deepEqual(jxaZoneRect(left, top, width, height, zone), expected, `${zoneCase.name} / ${zone}`);
		}
	});

	test(`zones tile the work area exactly: ${zoneCase.name}`, () => {
		const { left, top, width, height } = zoneCase.workArea;
		const l = jxaZoneRect(left, top, width, height, "left");
		const r = jxaZoneRect(left, top, width, height, "right");
		assert.equal(l.width + r.width, width, "halves cover the full width with no gap or overlap");
		assert.equal(l.x, left);
		assert.equal(r.x + r.width, left + width, "the right half reaches the work-area edge");

		const t = jxaZoneRect(left, top, width, height, "top");
		const b = jxaZoneRect(left, top, width, height, "bottom");
		assert.equal(t.height + b.height, height, "halves cover the full height");
		assert.equal(b.y + b.height, top + height, "the bottom half reaches the work-area edge");
	});
}

test("an unknown zone falls back to filling the work area", () => {
	assert.deepEqual(jxaZoneRect(0, 0, 1920, 1040, "nonsense"), { x: 0, y: 0, width: 1920, height: 1040 });
});

/* ------------------------------ centred windows ---------------------------- */

type CentreCase = {
	name: string;
	workArea: { left: number; top: number; width: number; height: number };
	size: { width: number; height: number };
	expected: ZoneRect;
};

const centreCases: CentreCase[] = JSON.parse(
	readFileSync(new URL("./fixtures/centre-cases.json", import.meta.url), "utf8"),
).cases;

function jxaCentredRect(area: CentreCase["workArea"], size: CentreCase["size"]): ZoneRect {
	const sandbox = { Math, result: null as unknown };
	vm.runInNewContext(
		`${ZONE_HELPERS}\nresult = centredRect(${area.left}, ${area.top}, ${area.width}, ${area.height}, ${size.width}, ${size.height});`,
		sandbox,
	);
	return JSON.parse(JSON.stringify(sandbox.result)) as ZoneRect;
}

for (const c of centreCases) {
	test(`macOS centred-window geometry matches the shared contract: ${c.name}`, () => {
		assert.deepEqual(jxaCentredRect(c.workArea, c.size), c.expected);
	});
}

/* ------------------------- windows that keep their size -------------------- */

/** A 1440 x 875 work area below a 25-point menu bar, as on a MacBook. */
const workArea = { left: 0, top: 25, width: 1440, height: 875 };

/** Where a width x height window that refused the zone's size ends up. */
function jxaAnchored(zone: string, width: number, height: number): [number, number] {
	const sandbox = { Math, result: null as unknown };
	const { left, top, width: w, height: h } = workArea;
	vm.runInNewContext(
		`${ZONE_HELPERS}
var zone = zoneRect(${left}, ${top}, ${w}, ${h}, ${JSON.stringify(zone)});
result = anchorInZone(zone, ${left}, ${top}, ${w}, ${h}, ${width}, ${height});`,
		sandbox,
	);
	const r = sandbox.result as ZoneRect;
	return [r.x, r.y];
}

// Calculator's fixed size.
const calc: [number, number] = [230, 410];

test("a fixed-size window snapped to a corner sits in that corner", () => {
	assert.deepEqual(jxaAnchored("topLeft", ...calc), [0, 25]);
	assert.deepEqual(jxaAnchored("topRight", ...calc), [1440 - 230, 25], "flush with the right edge");
	assert.deepEqual(jxaAnchored("bottomLeft", ...calc), [0, 900 - 410], "flush with the bottom edge");
	assert.deepEqual(jxaAnchored("bottomRight", ...calc), [1440 - 230, 900 - 410]);
});

test("a fixed-size window is centred along a half's full length", () => {
	const midY = 25 + Math.floor((875 - 410) / 2);
	assert.deepEqual(jxaAnchored("left", ...calc), [0, midY]);
	assert.deepEqual(jxaAnchored("right", ...calc), [1440 - 230, midY]);
	const midX = Math.floor((1440 - 230) / 2);
	assert.deepEqual(jxaAnchored("top", ...calc), [midX, 25]);
	assert.deepEqual(jxaAnchored("bottom", ...calc), [midX, 900 - 410]);
});

test("a fixed-size window snapped to full screen is centred", () => {
	assert.deepEqual(jxaAnchored("full", ...calc), [Math.floor((1440 - 230) / 2), 25 + Math.floor((875 - 410) / 2)]);
});

test("a window too big for its zone still keeps to the zone's edge and stays on screen", () => {
	// Wider than half the screen: it reaches in from the right edge instead
	// of hanging off it.
	assert.deepEqual(jxaAnchored("topRight", 900, 400), [1440 - 900, 25]);
	// Bigger than the whole work area: pinned top-left, title bar reachable.
	assert.deepEqual(jxaAnchored("bottomRight", 2000, 1200), [0, 25]);
});

test("a window that takes the zone's size lands exactly on the zone", () => {
	for (const zone of ["left", "right", "top", "bottom", "topLeft", "topRight", "bottomLeft", "bottomRight", "full"]) {
		const sandbox = { Math, result: null as unknown, expected: null as unknown };
		vm.runInNewContext(
			`${ZONE_HELPERS}
var z = zoneRect(0, 25, 1440, 875, ${JSON.stringify(zone)});
expected = z;
result = anchorInZone(z, 0, 25, 1440, 875, z.width, z.height);`,
			sandbox,
		);
		assert.deepEqual(
			JSON.parse(JSON.stringify(sandbox.result)),
			JSON.parse(JSON.stringify(sandbox.expected)),
			zone,
		);
	}
});

test("a centred custom key centres on its display's work area instead of using x/y", () => {
	const script = buildLaunchScript(
		launch({ positionMode: "custom", centreOnDisplay: true, monitorId: "724043442", width: 1000, height: 700 }),
	);
	assert.ok(script.includes('"centreOnDisplay":true'), "the flag reaches the script");
	assert.match(script, /cfg\.positionMode === 'custom' && cfg\.centreOnDisplay/);
	assert.match(
		script,
		/centredRect\(mon\.workLeft, mon\.workTop, mon\.workWidth, mon\.workHeight, cfg\.width, cfg\.height\)/,
	);
});

/* ----------------------------- monitor resolution -------------------------- */

type FakeMonitor = { deviceName: string; isPrimary: boolean };

function jxaResolveMonitor(monitors: FakeMonitor[], monitorId: string): FakeMonitor | null {
	const sandbox = { Math, result: null as unknown, monitors };
	vm.runInNewContext(
		`${ZONE_HELPERS}\nresult = resolveTargetMonitor(monitors, ${JSON.stringify(monitorId)});`,
		sandbox,
	);
	return sandbox.result === null ? null : (JSON.parse(JSON.stringify(sandbox.result)) as FakeMonitor);
}

const displays: FakeMonitor[] = [
	{ deviceName: "69733382", isPrimary: true },
	{ deviceName: "724043442", isPrimary: false },
];

test("a saved display is matched by its opaque id", () => {
	assert.equal(jxaResolveMonitor(displays, "724043442")?.deviceName, "724043442");
});

test("the primary sentinel resolves to the primary display", () => {
	assert.equal(jxaResolveMonitor(displays, "primary")?.deviceName, "69733382");
});

test("a disconnected display falls back to the primary", () => {
	assert.equal(
		jxaResolveMonitor(displays, "999999")?.deviceName,
		"69733382",
		"a missing display must not fail the press",
	);
});

test("with no displays at all there is nothing to resolve", () => {
	assert.equal(jxaResolveMonitor([], "primary"), null);
});

/* --------------------------- script well-formedness ------------------------ */

const allScripts: [string, string][] = [
	["launch (zone)", buildLaunchScript(launch())],
	[
		"launch (custom rect)",
		buildLaunchScript(launch({ positionMode: "custom", x: 10, y: 20, width: 800, height: 600 })),
	],
	[
		"launch (custom, centred)",
		buildLaunchScript(launch({ positionMode: "custom", centreOnDisplay: true, width: 800, height: 600 })),
	],
	["launch (no positioning)", buildLaunchScript(launch({ positionMode: "none" }))],
	["launch (minimized)", buildLaunchScript(launch({ positionMode: "minimize" }))],
	[
		"launch (with args and filter)",
		buildLaunchScript(launch({ launchArgs: "--profile work", titleFilter: "Inbox" })),
	],
	["capture", buildCaptureScript(launch())],
	["close (graceful)", buildCloseScript(close())],
	["close (closeThenKill)", buildCloseScript(close({ closeMode: "closeThenKill" }))],
	["close (kill)", buildCloseScript(close({ closeMode: "kill" }))],
	["launch (Steam game, zone)", buildLaunchScript(steamLaunch(), steamGame())],
	["launch (Steam game, no positioning)", buildLaunchScript(steamLaunch({ positionMode: "none" }), steamGame())],
	["capture (Steam game)", buildCaptureScript(steamLaunch(), steamGame())],
	["close (Steam game)", buildCloseScript(close({ appPath: "steam:1361210" }), steamGame())],
];

for (const [name, script] of allScripts) {
	test(`the ${name} script is syntactically valid JavaScript`, () => {
		assert.doesNotThrow(() => new vm.Script(script));
	});
}

test("every window-control script gates on Accessibility before touching System Events", () => {
	for (const [name, script] of allScripts) {
		assert.ok(script.includes("assertTrusted();"), `${name} must check the permission`);
		const gate = script.indexOf("assertTrusted();");
		const firstUse = script.indexOf("systemEvents()", script.indexOf("(function () {"));
		assert.ok(gate > 0, `${name} calls the gate`);
		if (firstUse !== -1) {
			assert.ok(
				script.includes("function systemEvents()"),
				`${name} reaches System Events only through the helper`,
			);
		}
	}
});

/* ------------------------- permission, run for real ------------------------ */

/**
 * Runs a capture or close script against a double of the JXA bridge and
 * System Events: one running TextEdit, whose window list is whatever
 * `windows` does. Enough of the bridge to follow the script from the
 * permission gate through to reading the app's windows.
 */
type PermissionWorld = {
	/** What AXIsProcessTrusted() answers. */
	trusted: boolean;
	/** Whether this is macOS 27.3 or later. */
	perApp: boolean;
	/** System Events' answer to proc.windows(). */
	windows: () => unknown[];
};

function nsString(value: string): unknown {
	return { isNil: () => false, __string: value };
}

function runPermissionScript(script: string, world: PermissionWorld): Record<string, unknown> {
	const textEdit = {
		bundleIdentifier: nsString("com.apple.TextEdit"),
		bundleURL: { isNil: () => false, path: nsString("/System/Applications/TextEdit.app") },
		localizedName: nsString("TextEdit"),
		processIdentifier: 4242,
	};
	const proc = { name: () => "TextEdit", windows: world.windows };
	const sandbox = {
		ObjC: {
			import: () => undefined,
			unwrap: (v: unknown) =>
				typeof v === "object" && v !== null && "__string" in v ? (v as { __string: string }).__string : v,
		},
		$: {
			AXIsProcessTrusted: () => world.trusted,
			NSProcessInfo: { processInfo: { isOperatingSystemAtLeastVersion: () => world.perApp } },
			NSWorkspace: {
				sharedWorkspace: {
					URLForApplicationWithBundleIdentifier: () => ({
						isNil: () => false,
						path: nsString("/System/Applications/TextEdit.app"),
					}),
					runningApplications: { count: 1, objectAtIndex: () => textEdit },
				},
			},
			NSThread: { sleepForTimeInterval: () => undefined },
			NSFileManager: { defaultManager: { displayNameAtPath: () => nsString("TextEdit") } },
			// One 1440 x 900 display with a 25-point menu bar.
			NSScreen: {
				screens: {
					count: 1,
					objectAtIndex: () => ({
						frame: { origin: { x: 0, y: 0 }, size: { width: 1440, height: 900 } },
						visibleFrame: { origin: { x: 0, y: 0 }, size: { width: 1440, height: 875 } },
						deviceDescription: {
							objectForKey: () => ({ isNil: () => false, stringValue: nsString("1") }),
						},
					}),
				},
			},
		},
		Application: (name: string) => {
			assert.equal(name, "System Events");
			return { processes: { whose: () => () => [proc] } };
		},
	};
	return JSON.parse(vm.runInNewContext(script, sandbox) as string) as Record<string, unknown>;
}

/** What System Events throws when macOS refuses window access. */
function refusal(): never {
	const e = new Error("osascript is not allowed assistive access.") as Error & { errorNumber: number };
	e.errorNumber = -25211;
	throw e;
}

const textEditKey = launch({ appPath: "bundle:com.apple.TextEdit", positionMode: "custom" });
const textEditClose = close({ appPath: "bundle:com.apple.TextEdit" });

test("without the permission, macOS 27.3 and later are sent to System & App Protection Override", () => {
	const result = runPermissionScript(buildCaptureScript(textEditKey), {
		trusted: false,
		perApp: true,
		windows: refusal,
	});
	assert.deepEqual(result, {
		ok: false,
		error: OVERRIDE_MESSAGE,
		permission: { kind: "none", app: "TextEdit", perApp: true },
	});
});

test("without the permission, earlier macOS is still sent to Accessibility", () => {
	const result = runPermissionScript(buildCaptureScript(textEditKey), {
		trusted: false,
		perApp: false,
		windows: refusal,
	});
	assert.deepEqual(result, {
		ok: false,
		error: ACCESSIBILITY_MESSAGE,
		permission: { kind: "none", app: "TextEdit", perApp: false },
	});
});

test("an app left out of Stream Deck's list is named, not reported as having no window", () => {
	// macOS 27.3: AXIsProcessTrusted() is true once Stream Deck may control
	// any app, and the app at hand refuses its windows instead.
	const result = runPermissionScript(buildCaptureScript(textEditKey), {
		trusted: true,
		perApp: true,
		windows: refusal,
	});
	assert.equal(result.ok, false);
	assert.equal(result.error, APP_NOT_ALLOWED_MESSAGE.split("{app}").join("TextEdit"));
	assert.deepEqual(result.permission, { kind: "app", app: "TextEdit", perApp: true });
	assert.ok(!String(result.error).includes("{app}"), "every placeholder is filled in");
});

test("a refused app fails a launch at once instead of waiting out a timeout", () => {
	// The app is running, so the very first look at its windows is refused.
	const result = runPermissionScript(buildLaunchScript(textEditKey), {
		trusted: true,
		perApp: true,
		windows: refusal,
	});
	assert.equal(result.ok, false);
	assert.match(String(result.error), /isn't allowed to control TextEdit/);
});

test("closing a refused app reports the refusal rather than claiming there was nothing to close", () => {
	const result = runPermissionScript(buildCloseScript(textEditClose), {
		trusted: true,
		perApp: true,
		windows: refusal,
	});
	assert.equal(result.ok, false);
	assert.match(String(result.error), /isn't allowed to control TextEdit/);
});

test("before macOS 27.3 a refused app means Stream Deck has no permission at all", () => {
	const result = runPermissionScript(buildCaptureScript(textEditKey), {
		trusted: true,
		perApp: false,
		windows: refusal,
	});
	assert.equal(result.ok, false);
	assert.equal(result.error, ACCESSIBILITY_MESSAGE);
	assert.deepEqual(result.permission, { kind: "none", app: "TextEdit", perApp: false });
});

test("any other error reading windows still means the app has none", () => {
	const result = runPermissionScript(buildCaptureScript(textEditKey), {
		trusted: true,
		perApp: true,
		windows: () => {
			const e = new Error("Can't get object.") as Error & { errorNumber: number };
			e.errorNumber = -1728;
			throw e;
		},
	});
	assert.equal(result.ok, false);
	assert.match(String(result.error), /does not appear to be running with a visible window/);
	assert.equal(result.permission, undefined, "not a permission problem");
});

/**
 * A System Events window whose position and size can be read and set, or, for
 * an app like Calculator, whose size can't be changed at all.
 */
function movableWindow(title: string, frame: [number, number, number, number], fixedSize = false) {
	let position = [frame[0], frame[1]];
	let size = [frame[2], frame[3]];
	return {
		name: () => title,
		get position() {
			return () => position;
		},
		set position(value: number[]) {
			position = value;
		},
		get size() {
			return () => size;
		},
		set size(value: number[]) {
			if (!fixedSize) size = value;
		},
		attributes: { byName: () => ({ value: false }) },
		frame: () => [...position, ...size],
	};
}

test("a launch that finds the app's window positions it and reports success", () => {
	// The helpers that finish a press are top-level functions reading the
	// key's config, so this fails if the config is only visible to the body.
	const window = movableWindow("notes.txt", [100, 50, 400, 300]);
	const key = launch({
		appPath: "bundle:com.apple.TextEdit",
		positionMode: "custom",
		x: 10,
		y: 20,
		width: 800,
		height: 600,
	});
	const result = runPermissionScript(buildLaunchScript(key), {
		trusted: true,
		perApp: true,
		windows: () => [window],
	});
	assert.equal(result.error, undefined);
	assert.equal(result.ok, true);
	assert.equal(result.launched, false, "the running app's window was reused");
	assert.equal(result.positioned, true);
	assert.deepEqual(window.frame(), [10, 20, 800, 600]);
});

test("a fixed-size window launched to the top-right corner ends up in that corner", () => {
	const calculator = movableWindow("Calculator", [600, 300, 230, 410], true);
	const key = launch({ appPath: "bundle:com.apple.TextEdit", positionMode: "zone", zone: "topRight" });
	const result = runPermissionScript(buildLaunchScript(key), {
		trusted: true,
		perApp: true,
		windows: () => [calculator],
	});
	assert.equal(result.ok, true);
	assert.deepEqual(calculator.frame(), [1440 - 230, 25, 230, 410]);
});

test("a window that takes the zone's size fills it", () => {
	const window = movableWindow("notes.txt", [600, 300, 230, 410]);
	const key = launch({ appPath: "bundle:com.apple.TextEdit", positionMode: "zone", zone: "topRight" });
	const result = runPermissionScript(buildLaunchScript(key), {
		trusted: true,
		perApp: true,
		windows: () => [window],
	});
	assert.equal(result.ok, true);
	assert.deepEqual(window.frame(), [720, 25, 720, 437]);
});

test("the key's config is visible to top-level helpers, not just the script body", () => {
	const sandbox = { ObjC: { import: () => undefined }, result: null as unknown };
	vm.runInNewContext(
		`${PROLOG}
function readConfig() { return CFG.appPath; }
(function () {
${jsConfig(launch({ appPath: "bundle:com.apple.Calculator" }))}
    result = readConfig();
})();`,
		sandbox,
	);
	assert.equal(sandbox.result, "bundle:com.apple.Calculator");
});

test("an allowed app's window is read as before", () => {
	const window = { name: () => "notes.txt", position: () => [100, 50], size: () => [800, 600] };
	const result = runPermissionScript(buildCaptureScript(textEditKey), {
		trusted: true,
		perApp: true,
		windows: () => [window],
	});
	assert.equal(result.ok, true);
	assert.deepEqual([result.x, result.y, result.width, result.height], [100, 50, 800, 600]);
});

test("the target application is never scripted directly", () => {
	for (const [name, script] of allScripts) {
		// Application(...) is only ever System Events; anything else would raise
		// a per-app "wants to control" prompt for every app a user configures.
		const calls = script.match(/Application\((.*?)\)/g) ?? [];
		for (const call of calls) {
			assert.match(call, /'System Events'/, `${name} may only script System Events, found: ${call}`);
		}
	}
});

test("launching goes through /usr/bin/open, not an Apple Event", () => {
	const script = buildLaunchScript(launch());
	assert.ok(script.includes("runTool('/usr/bin/open'"), "the launcher shells out to open");
	assert.ok(!script.includes(".activate()"), "the target app's own activate must never be called");
});

/* -------------------------------- Steam games ------------------------------ */

test("a Steam game is opened by its steam:// URL", () => {
	const script = buildLaunchScript(steamLaunch(), steamGame());
	assert.ok(script.includes("STEAM = {"), "the resolved game is embedded");
	assert.ok(script.includes('"launchUrl":"steam://rungameid/1361210"'));
	assert.ok(script.includes("runTool('/usr/bin/open', [STEAM.launchUrl])"), "Steam starts the game, not the plugin");
});

test("an ordinary key carries no Steam target at all", () => {
	// STEAM is declared null in the prolog; a non-game key must never assign it.
	for (const script of [buildLaunchScript(launch()), buildCaptureScript(launch()), buildCloseScript(close())]) {
		assert.ok(script.includes("var STEAM = null;"), "the variable always exists");
		assert.ok(!script.includes("STEAM = {"), "and is only assigned for a game");
	}
});

test("a game that isn't being positioned is not waited for", () => {
	// Steam's bootstrap, shader compilation and anti-cheat can take minutes; a
	// key with nothing to do to the window must not fail on that.
	const script = buildLaunchScript(steamLaunch({ positionMode: "none" }), steamGame());
	assert.ok(script.includes("if (STEAM && CFG.positionMode === 'none') {"), "the wait is skipped outright");

	// The last wait in the script is the app's own: the helper that opens a
	// document carries a wait loop too, and comes earlier in the text.
	const skip = script.indexOf("if (STEAM && CFG.positionMode === 'none') {");
	const wait = script.lastIndexOf("var deadline = Date.now()");
	assert.ok(skip !== -1 && wait !== -1 && skip < wait, "and skipped before the wait loop, not after it");
});

test("a game's windows are recognized by its install directory", () => {
	const script = buildLaunchScript(steamLaunch(), steamGame());
	// A game's executable name is the developer's choice, so the install
	// directory is the only thing that reliably bounds "windows of this game".
	assert.ok(script.includes("function steamRunningApps("), "matching has its own path");
	assert.ok(script.includes("appPath.indexOf(prefix) !== 0"), "which is a prefix match on where the files are");
	assert.ok(script.includes('"installDir":"/Users/x/Library/Application Support/Steam/steamapps/common/Darktide"'));
});

test("a game with no files reports that, rather than timing out", () => {
	const script = buildLaunchScript(steamLaunch(), steamGame({ installDir: "" }));
	assert.ok(script.includes("does not appear to be installed in any Steam library"), "the message names the problem");
	assert.ok(
		script.includes("!STEAM.installDir && !CFG.processName"),
		"unless a process-name override can identify it",
	);
});

test("force-quitting uses NSRunningApplication, not the app's quit event", () => {
	const script = buildCloseScript(close({ closeMode: "kill" }));
	assert.ok(script.includes("forceTerminate"));
	// ObjC zero-argument methods are properties in JXA; calling one would invoke
	// the value it returned and throw.
	assert.ok(!script.includes("forceTerminate()"), "must not be called as a function");
	assert.ok(!script.includes(".quit()"), "the app's quit Apple Event must never be sent");
});

test("graceful close presses the window's own close button", () => {
	const script = buildCloseScript(close());
	assert.ok(script.includes("AXCloseButton"), "equivalent to clicking the red button, so save prompts still appear");
	assert.ok(script.includes("AXPress"));
});

test("the config is embedded and reachable by the script", () => {
	const script = buildLaunchScript(launch({ titleFilter: "Inbox", waitSeconds: 42 }));
	assert.ok(script.includes("CFG = {"), "the config is embedded as a literal");
	assert.ok(!script.includes("var CFG = {"), "the body assigns the global, not a local of its own");
	assert.ok(script.includes('"titleFilter":"Inbox"'));
	assert.ok(script.includes('"waitSeconds":42'));
});

test("a virtual desktop carried over from Windows is ignored, not honoured", () => {
	const script = buildLaunchScript(launch({ virtualDesktop: "Work" }));
	// The value rides along inside CFG but nothing ever reads it.
	assert.ok(script.includes('"virtualDesktop":"Work"'), "the setting is preserved in the config");
	assert.ok(!script.includes("CFG.virtualDesktop"), "and is never acted on");
	assert.ok(script.includes("movedDesktop: false"), "the result reports no desktop move");
});

test("positioning does not compensate for invisible borders", () => {
	// That compensation is a Win32 concern: the AX frame is the visible frame.
	const script = buildLaunchScript(launch());
	assert.ok(!script.includes("ExtendedFrameBounds") && !script.includes("DwmGetWindowAttribute"));
});

test("a minimized window is restored before a rectangle is applied", () => {
	const script = buildLaunchScript(launch());
	const restore = script.indexOf("setAttrValue(win, 'AXMinimized', false)");
	const move = script.indexOf("win.position = [rect.x, rect.y]");
	assert.ok(restore !== -1 && move !== -1);
	assert.ok(restore < move, "the window is un-minimized first");
});

test("minimize mode launches in the background and minimizes instead of raising", () => {
	const script = buildLaunchScript(launch({ positionMode: "minimize" }));
	assert.ok(script.includes("if (CFG.positionMode === 'minimize') args.unshift('-g');"), "open -g keeps focus");
	const minimize = script.indexOf("setAttrValue(target.win, 'AXMinimized', true)");
	const raise = script.indexOf("raise(target);", minimize);
	const ret = script.indexOf("return {", minimize);
	assert.ok(minimize !== -1, "the window is minimized");
	assert.ok(ret !== -1 && ret < raise, "and the script returns before the window would be raised");
});

/* ------------------------------ result parsing ----------------------------- */

test("a successful launch result parses into the shared shape", () => {
	const parsed = parseLastJsonLine<LaunchResult>(
		'{"ok":true,"launched":true,"positioned":true,"movedDesktop":false,"pid":501,"title":"general — Slack"}',
	);
	assert.equal(parsed.ok, true);
	const value = parsed.ok ? parsed.value : null;
	assert.equal(value?.ok, true);
	assert.equal(value?.ok === true && value.launched, true);
	assert.equal(value?.ok === true && value.pid, 501);
	assert.equal(value?.ok === true && value.movedDesktop, false);
});

test("a focus-without-launch result reports launched: false", () => {
	const parsed = parseLastJsonLine<LaunchResult>(
		'{"ok":true,"launched":false,"positioned":true,"movedDesktop":false,"pid":501,"title":"Slack"}',
	);
	assert.equal(parsed.ok && parsed.value.ok === true && parsed.value.launched, false);
});

test("a permission failure parses into the failure shape", () => {
	const parsed = parseLastJsonLine<LaunchResult>(JSON.stringify({ ok: false, error: ACCESSIBILITY_MESSAGE }));
	assert.equal(parsed.ok && parsed.value.ok, false);
	assert.equal(parsed.ok && parsed.value.ok === false && parsed.value.error, ACCESSIBILITY_MESSAGE);
});

test("a not-found failure parses into the failure shape", () => {
	const message =
		'Could not find the application for "bundle:com.example.gone". Re-pick the app in the key settings.';
	const parsed = parseLastJsonLine<LaunchResult>(JSON.stringify({ ok: false, error: message }));
	assert.equal(parsed.ok && parsed.value.ok === false && parsed.value.error, message);
});

test("a capture result parses into the shared shape", () => {
	const parsed = parseLastJsonLine<CaptureResult>(
		'{"ok":true,"x":100,"y":37,"width":1200,"height":800,"title":"Inbox","maximized":false}',
	);
	assert.equal(parsed.ok && parsed.value.ok === true && parsed.value.width, 1200);
	assert.equal(parsed.ok && parsed.value.ok === true && parsed.value.y, 37);
});

test("a close result reports found, closed and killed", () => {
	const parsed = parseLastJsonLine<CloseResult>('{"ok":true,"found":3,"closed":3,"killed":1}');
	assert.equal(parsed.ok && parsed.value.ok === true && parsed.value.found, 3);
	assert.equal(parsed.ok && parsed.value.ok === true && parsed.value.killed, 1);
});

test("closing nothing is a success, not an error", () => {
	const parsed = parseLastJsonLine<CloseResult>('{"ok":true,"found":0,"closed":0,"killed":0}');
	assert.equal(parsed.ok && parsed.value.ok, true);
	assert.equal(parsed.ok && parsed.value.ok === true && parsed.value.found, 0);
});
