import streamDeck, {
	action,
	DidReceiveSettingsEvent,
	KeyDownEvent,
	SendToPluginEvent,
	SingletonAction,
	WillAppearEvent,
} from "@elgato/streamdeck";
import type { JsonValue } from "@elgato/utils";

import { getBackend, type AdminHelperStatus } from "../platform";
import { toMonitorItems, type MonitorItem } from "../monitors";
import { toConfig, type LaunchSettings } from "../settings";
import { wrapTitle } from "../titles";
import { offerPermissionHelp, openPermissionSettings } from "./permissions";
import {
	applyAutoIcon,
	applyAutoTitle,
	chooseAppIcon,
	sendAppIcons,
	sendInstalledApps,
	sendRunningApps,
	sendSteamGames,
} from "./pickers";

const logger = streamDeck.logger.createScope("LaunchApp");

/** Minimal surface needed by setStatus — satisfied by both key and dial actions. */
type SettingsHolder = {
	getSettings(): Promise<LaunchSettings>;
	setSettings(settings: LaunchSettings): Promise<void>;
};

@action({ UUID: "com.bowerstudio.snap-launcher.launch" })
export class LaunchApp extends SingletonAction<LaunchSettings> {
	/**
	 * Seed defaults once so the Property Inspector checkboxes reflect the
	 * behavior the plugin will actually use.
	 */
	override async onWillAppear(ev: WillAppearEvent<LaunchSettings>): Promise<void> {
		const settings = ev.payload.settings;

		const seeded: LaunchSettings = { ...settings };
		let changed = false;
		if (seeded.focusIfRunning === undefined) {
			seeded.focusIfRunning = true;
			changed = true;
		}
		if (seeded.waitSeconds === undefined) {
			seeded.waitSeconds = 10;
			changed = true;
		}
		if (seeded.positionMode === undefined) {
			// Migrate legacy keys from applyPosition; new keys default to zone.
			seeded.positionMode = (seeded.applyPosition ?? true) ? "zone" : "none";
			changed = true;
		}
		if (seeded.appSource === undefined) {
			seeded.appSource = "installed";
			changed = true;
		}
		if (changed) {
			await ev.action.setSettings(seeded);
		}

		// Plugin-set titles and images don't survive Stream Deck restarts;
		// re-apply ours. Stream Deck ignores either one whenever the user has
		// set a Title or an image of their own.
		if (ev.action.isKey()) {
			if (settings.autoTitle) {
				await ev.action.setTitle(wrapTitle(settings.autoTitle));
			}
			if (settings.autoImage) {
				await ev.action.setImage(settings.autoImage);
			}
		}

		// A key configured before the plugin looked for app icons has never had
		// one found; do that once, without holding up the rest of the keys
		// appearing. Keys that have been looked up already return immediately.
		void applyAutoIcon(ev.action, seeded);
	}

	/**
	 * Auto-title the key with the app's name, and set its image to the app's
	 * own icon, when a different app is picked.
	 */
	override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<LaunchSettings>): Promise<void> {
		await applyAutoTitle(ev);
		await applyAutoIcon(ev.action, ev.payload.settings);
	}

	/** Launch or focus the app, then move its window to the saved rectangle. */
	override async onKeyDown(ev: KeyDownEvent<LaunchSettings>): Promise<void> {
		const settings = ev.payload.settings;
		if (!settings.appPath) {
			await ev.action.showAlert();
			await this.setStatus(ev.action, "No application selected — open the key settings and pick one.");
			return;
		}

		try {
			const result = await getBackend().launch(toConfig(settings));

			if (result.ok) {
				logger.debug(
					`ok launched=${result.launched} positioned=${result.positioned} movedDesktop=${result.movedDesktop} pid=${result.pid}`,
				);
				await ev.action.showOk();
			} else {
				logger.error(`Launch failed: ${result.error}`);
				await ev.action.showAlert();
				await this.setStatus(ev.action, `Launch failed: ${result.error}`);
				offerPermissionHelp(result.permission);
			}
		} catch (e) {
			const message = e instanceof Error ? e.message : String(e);
			logger.error(`Launch error: ${message}`);
			await ev.action.showAlert();
			await this.setStatus(ev.action, `Launch error: ${message}`);
		}
	}

	/** Routes messages from the Property Inspector. */
	override async onSendToPlugin(ev: SendToPluginEvent<JsonValue, LaunchSettings>): Promise<void> {
		const payload = ev.payload;
		if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
			return;
		}
		const event = (payload as Record<string, JsonValue>)["event"];

		if (event === "getRunningApps") {
			await sendRunningApps();
		} else if (event === "getInstalledApps") {
			await sendInstalledApps();
		} else if (event === "getSteamGames") {
			await sendSteamGames();
		} else if (event === "getAppIcons") {
			await sendAppIcons(ev.action);
		} else if (event === "chooseAppIcon") {
			const chosen = (payload as Record<string, JsonValue>)["path"];
			await chooseAppIcon(ev.action, typeof chosen === "string" ? chosen : "");
		} else if (event === "getMonitors") {
			await this.sendMonitors();
		} else if (event === "captureWindow") {
			await this.captureWindow(ev);
		} else if (event === "getAdminHelper") {
			await this.sendAdminHelper(() => getBackend().adminHelperStatus());
		} else if (event === "installAdminHelper") {
			await this.sendAdminHelper(
				() => getBackend().installAdminHelper(),
				"Waiting for you to approve the Windows permission prompt…",
			);
		} else if (event === "removeAdminHelper") {
			await this.sendAdminHelper(
				() => getBackend().removeAdminHelper(),
				"Waiting for you to approve the Windows permission prompt…",
			);
		} else if (event === "openPermissionSettings") {
			await openPermissionSettings();
		}
	}

	/**
	 * Runs an administrator-helper operation and sends its outcome to the
	 * Property Inspector. When the operation waits on the user, a busy status
	 * goes first so the PI can say what it is waiting for.
	 */
	private async sendAdminHelper(operation: () => Promise<AdminHelperStatus>, busy?: string): Promise<void> {
		if (busy) {
			await streamDeck.ui.sendToPropertyInspector({
				event: "adminHelper",
				supported: true,
				installed: false,
				busy: true,
				message: busy,
			});
		}

		let status: AdminHelperStatus;
		try {
			status = await operation();
		} catch (e) {
			const message = e instanceof Error ? e.message : String(e);
			logger.error(`Administrator helper: ${message}`);
			status = { supported: true, installed: false, message: `Could not check the helper: ${message}` };
		}
		await streamDeck.ui.sendToPropertyInspector({ event: "adminHelper", busy: false, ...status });
	}

	/** Sends the connected monitors (geometry + label) to the Property Inspector. */
	private async sendMonitors(): Promise<void> {
		let items: MonitorItem[] = [];

		try {
			const monitors = await getBackend().listMonitors();
			if (Array.isArray(monitors)) {
				items = toMonitorItems(monitors);
			}
		} catch (e) {
			logger.error(`Failed to list monitors: ${e instanceof Error ? e.message : String(e)}`);
		}

		await streamDeck.ui.sendToPropertyInspector({ event: "getMonitors", items });
	}

	/** Captures the current window rect of the configured app into settings. */
	private async captureWindow(ev: SendToPluginEvent<JsonValue, LaunchSettings>): Promise<void> {
		const key = ev.action.isKey() ? ev.action : undefined;
		const settings = await ev.action.getSettings();

		if (!settings.appPath) {
			await key?.showAlert();
			await this.setStatus(ev.action, "Pick an application first, then capture.");
			return;
		}

		try {
			const result = await getBackend().capture(toConfig(settings));

			if (result.ok) {
				// A centred key only uses the size; the position is still saved,
				// so unticking Centre leaves the captured spot in place.
				const where = settings.centreOnDisplay ? "centred on the display" : `at (${result.x}, ${result.y})`;
				const status =
					`Saved ${result.width}×${result.height} ${where}` +
					(result.maximized ? " — window was maximized" : "");
				await ev.action.setSettings({
					...settings,
					x: result.x,
					y: result.y,
					width: result.width,
					height: result.height,
					captureStatus: status,
				});
				await key?.showOk();
			} else {
				await this.setStatus(ev.action, result.error);
				await key?.showAlert();
				offerPermissionHelp(result.permission);
			}
		} catch (e) {
			const message = e instanceof Error ? e.message : String(e);
			logger.error(`Capture failed: ${message}`);
			await this.setStatus(ev.action, `Capture failed: ${message}`);
			await key?.showAlert();
		}
	}

	/** Writes a status line into settings; the PI shows it via a bound field. */
	private async setStatus(holder: SettingsHolder, message: string): Promise<void> {
		try {
			const settings = await holder.getSettings();
			await holder.setSettings({ ...settings, captureStatus: message });
		} catch (e) {
			logger.warn(`Could not persist status: ${e instanceof Error ? e.message : String(e)}`);
		}
	}
}
