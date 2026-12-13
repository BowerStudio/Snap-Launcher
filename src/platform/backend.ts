import type {
	AdminHelperStatus,
	AppIconList,
	AppIconResult,
	CaptureResult,
	CloseConfig,
	CloseResult,
	InstalledApp,
	LaunchConfig,
	LaunchResult,
	MonitorEntry,
	PermissionHelpOutcome,
	PermissionProblem,
	RunningApp,
} from "./types";

/**
 * Optional capabilities a backend may or may not provide. Consumers ask the
 * backend rather than checking the platform name, so adding a platform never
 * means hunting down process.platform checks.
 */
export type PlatformFeatures = {
	/** Whether LaunchConfig.virtualDesktop is honored (Windows) or ignored (macOS). */
	readonly virtualDesktop: boolean;
};

/**
 * The complete set of OS operations the plugin performs. Every supported
 * platform implements all of it, with identical argument and result shapes;
 * failures are reported in-band (ok: false) where the operation has a result
 * type for it, and by rejection where it returns a plain list.
 */
export type PlatformBackend = {
	readonly platform: string;
	readonly features: PlatformFeatures;

	/** Launches or focuses the configured app, then positions its window. */
	launch(config: LaunchConfig): Promise<LaunchResult>;

	/** Reads the current rectangle of the configured app's window. */
	capture(config: LaunchConfig): Promise<CaptureResult>;

	/** Closes (or force-quits) the configured app's windows. */
	close(config: CloseConfig): Promise<CloseResult>;

	/** Apps that currently own a visible window, one entry per app. */
	listRunningApps(): Promise<RunningApp[]>;

	/** User-facing installed applications, sorted by name. */
	listInstalledApps(): Promise<InstalledApp[]>;

	/**
	 * Installed Steam games, sorted by name; empty when Steam isn't installed.
	 * Separate from listInstalledApps() because a library of games would swamp
	 * the applications list, and because a game is picked for its own reasons.
	 */
	listSteamGames(): Promise<InstalledApp[]>;

	/** Connected displays with bounds and work areas. */
	listMonitors(): Promise<MonitorEntry[]>;

	/**
	 * The icon the application ships alongside itself, rendered to a PNG data
	 * URI. Reports "no icon" in-band (found: false) rather than by rejecting —
	 * an app without one is ordinary, and a key that cannot show its app's icon
	 * still works perfectly well.
	 */
	findAppIcon(appPath: string): Promise<AppIconResult>;

	/**
	 * Every distinct icon that could stand for the application, rendered the
	 * same way, for the user to pick from when the automatic choice is wrong.
	 * Like findAppIcon, finding none is an ordinary result.
	 */
	listAppIcons(appPath: string): Promise<AppIconList>;

	/** Whether the administrator helper is set up. */
	adminHelperStatus(): Promise<AdminHelperStatus>;

	/**
	 * Sets up (or updates) the administrator helper. Shows the OS consent
	 * prompt, so it waits on the user; declining is reported in-band.
	 */
	installAdminHelper(): Promise<AdminHelperStatus>;

	/** Removes the administrator helper. Shows the OS consent prompt too. */
	removeAdminHelper(): Promise<AdminHelperStatus>;

	/**
	 * Opens the OS settings page where Stream Deck is given permission to
	 * control other apps' windows. Windows asks for no such permission, so
	 * there it does nothing.
	 */
	openPermissionSettings(): Promise<void>;

	/**
	 * Explains a permission problem in a dialog of the OS's own, with a button
	 * that opens the settings page where it is fixed, and opens it if asked.
	 * Resolves once the dialog is answered or times out. Never "suppressed":
	 * deciding when not to show it is the caller's business.
	 */
	showPermissionHelp(problem: PermissionProblem): Promise<PermissionHelpOutcome>;
};
