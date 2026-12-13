import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";

import { PermissionGate, SNOOZE_MS } from "../src/permission-gate.ts";
import {
	NOT_NOW_BUTTON,
	OPEN_SETTINGS_BUTTON,
	buildPermissionHelpScript,
	permissionHelpText,
} from "../src/platform/macos/permission-help.ts";
import type { PermissionHelpOutcome, PermissionProblem } from "../src/platform/types.ts";

const noPermission: PermissionProblem = { kind: "none", app: "Calculator", perApp: true };
const calculatorRefused: PermissionProblem = { kind: "app", app: "Calculator", perApp: true };

/* --------------------------------- the words ------------------------------- */

test("with no permission at all, the steps add Stream Deck and then the app", () => {
	const { heading, steps } = permissionHelpText(noPermission);
	assert.match(heading, /Allow Stream Deck/);
	assert.match(steps, /System & App Protection Override, click \+ and choose Elgato Stream Deck/);
	assert.match(steps, /Choose Apps, add Calculator, and set it to Always/);
	assert.match(steps, /Press the key again/);
});

test("with the app missing from Stream Deck's list, the steps add just that app", () => {
	const { heading, steps } = permissionHelpText(calculatorRefused);
	assert.equal(heading, "Allow Stream Deck to control Calculator");
	assert.match(steps, /Click ⓘ next to Elgato Stream Deck/);
	assert.match(steps, /Click \+, choose Calculator, set it to Always, and click Done/);
});

test("an app that couldn't be named is still explained", () => {
	assert.match(permissionHelpText({ kind: "app", app: "", perApp: true }).steps, /choose the app/);
	assert.match(permissionHelpText({ kind: "none", app: "", perApp: true }).steps, /add the apps your keys arrange/);
});

test("before macOS 27.3 the steps point to Accessibility", () => {
	const { steps } = permissionHelpText({ kind: "none", app: "Calculator", perApp: false });
	assert.match(steps, /Under Accessibility, turn on Elgato Stream Deck/);
	assert.doesNotMatch(steps, /System & App Protection Override/);
});

test("every step list starts with the button the dialog offers", () => {
	for (const problem of [noPermission, calculatorRefused, { ...noPermission, perApp: false }]) {
		assert.match(permissionHelpText(problem).steps, new RegExp(`1\\. Click ${OPEN_SETTINGS_BUTTON}\\.`));
	}
});

/* -------------------------------- the dialog ------------------------------- */

test("the dialog script is valid JavaScript for every kind of problem", () => {
	for (const problem of [
		noPermission,
		calculatorRefused,
		{ kind: "none" as const, app: 'Bob\'s "App"', perApp: false },
	]) {
		assert.doesNotThrow(() => new vm.Script(buildPermissionHelpScript(problem)));
	}
});

test("the dialog offers Not Now and Open Settings, with Open Settings the default", () => {
	const script = buildPermissionHelpScript(noPermission);
	assert.ok(script.includes(`buttons: [${JSON.stringify(NOT_NOW_BUTTON)}, ${JSON.stringify(OPEN_SETTINGS_BUTTON)}]`));
	assert.ok(script.includes(`defaultButton: ${JSON.stringify(OPEN_SETTINGS_BUTTON)}`));
	assert.ok(script.includes(`cancelButton: ${JSON.stringify(NOT_NOW_BUTTON)}`));
});

test("for a refused app the dialog first gives way to macOS's own question", () => {
	const script = buildPermissionHelpScript(calculatorRefused);
	assert.match(
		script,
		/if \(problem\.kind === 'app' && waitForSystemQuestion\(1500\)\) return \{ outcome: 'systemAsking' \};/,
	);
	assert.ok(script.includes("com.apple.accessibility.universalAccessAuthWarn"));
});

/* --------------------------------- the gate -------------------------------- */

function gateWith(outcomes: PermissionHelpOutcome[]) {
	let clock = 1_000_000;
	const shown: PermissionProblem[] = [];
	const gate = new PermissionGate(
		async (problem) => {
			shown.push(problem);
			return outcomes.shift() ?? "dismissed";
		},
		() => clock,
	);
	return { gate, shown, advance: (ms: number) => (clock += ms) };
}

test("Not Now quiets the same problem for a while, then it comes back", async () => {
	const { gate, shown, advance } = gateWith(["dismissed", "dismissed"]);
	assert.equal(await gate.offer(calculatorRefused), "dismissed");
	assert.equal(await gate.offer(calculatorRefused), "suppressed");
	advance(SNOOZE_MS + 1);
	assert.equal(await gate.offer(calculatorRefused), "dismissed");
	assert.equal(shown.length, 2);
});

test("Not Now for one app doesn't quiet another", async () => {
	const { gate, shown } = gateWith(["dismissed", "dismissed"]);
	await gate.offer(calculatorRefused);
	await gate.offer({ kind: "app", app: "TextEdit", perApp: true });
	assert.equal(shown.length, 2);
});

test("having no permission at all is one problem, whichever key hit it", async () => {
	const { gate, shown } = gateWith(["dismissed"]);
	await gate.offer(noPermission);
	assert.equal(await gate.offer({ kind: "none", app: "TextEdit", perApp: true }), "suppressed");
	assert.equal(shown.length, 1);
});

test("after Open Settings a press that still fails shows the steps again", async () => {
	const { gate, shown } = gateWith(["opened", "opened"]);
	await gate.offer(calculatorRefused);
	await gate.offer(calculatorRefused);
	assert.equal(shown.length, 2);
});

test("only one dialog shows at a time", async () => {
	let answer: (outcome: PermissionHelpOutcome) => void = () => undefined;
	let shown = 0;
	const gate = new PermissionGate(
		() =>
			new Promise((resolve) => {
				shown++;
				answer = resolve;
			}),
	);
	const first = gate.offer(calculatorRefused);
	assert.equal(await gate.offer({ kind: "app", app: "TextEdit", perApp: true }), "suppressed");
	answer("opened");
	assert.equal(await first, "opened");
	assert.equal(shown, 1);
});

test("a dialog that fails to show doesn't stop the next one", async () => {
	let calls = 0;
	const gate = new PermissionGate(async () => {
		calls++;
		if (calls === 1) throw new Error("osascript failed");
		return "opened";
	});
	await assert.rejects(() => gate.offer(calculatorRefused));
	assert.equal(await gate.offer(calculatorRefused), "opened");
});
