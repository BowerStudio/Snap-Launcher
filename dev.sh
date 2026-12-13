#!/usr/bin/env bash
#
# One-command dev & deployment helper for the Snap Launcher Stream Deck plugin,
# for macOS. The counterpart of dev.ps1: same tasks, same behaviour.
#
# Installs npm dependencies (and the Elgato Maker CLI when a task needs it),
# builds the plugin bundle, and runs the requested task. Run from anywhere; the
# script always operates on its own repo.
#
# Usage: ./dev.sh [task] [--skip-install]
#
#   build    Install dependencies and build the plugin bundle. (default)
#   link     Build, then link the .sdPlugin folder into Stream Deck — one-time dev setup.
#   watch    Ensure the plugin is linked, then rebuild on every save and restart it in Stream Deck. Ctrl+C to stop.
#   pack     Build and produce the shareable .streamDeckPlugin installer in the repo root.
#   restart  Just restart the plugin inside Stream Deck.
#
#   --skip-install  Skip the "npm install" step (useful when dependencies are known to be current).
#
# Examples:
#   ./dev.sh            Install dependencies and build.
#   ./dev.sh watch      The dev loop: save a file, the plugin rebuilds and restarts.
#   ./dev.sh pack       Create com.bowerstudio.snap-launcher.streamDeckPlugin for distribution.

set -euo pipefail

PLUGIN_ID="com.bowerstudio.snap-launcher"
SD_PLUGIN="$PLUGIN_ID.sdPlugin"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGINS_DIR="$HOME/Library/Application Support/com.elgato.StreamDeck/Plugins"

usage() {
	sed -n '/^# Usage:/,/for distribution\./p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

step() {
	printf '\033[36m==> %s\033[0m\n' "$1"
}

warn() {
	printf '\033[33mWARNING: %s\033[0m\n' "$1" >&2
}

die() {
	printf '\033[31mERROR: %s\033[0m\n' "$1" >&2
	exit 1
}

# Runs a command, naming it first and failing with that name if it fails.
checked() {
	local description="$1"
	shift
	step "$description"
	"$@" || die "$description failed (exit code $?)."
}

TASK="build"
SKIP_INSTALL=false
for arg in "$@"; do
	case "$arg" in
		build | link | watch | pack | restart) TASK="$arg" ;;
		--skip-install | -SkipInstall) SKIP_INSTALL=true ;;
		-h | --help | help)
			usage
			exit 0
			;;
		*)
			usage >&2
			die "Unknown argument: $arg"
			;;
	esac
done

[[ "$(uname -s)" == "Darwin" ]] || die "dev.sh is for macOS. On Windows, use dev.ps1."

assert_node() {
	command -v node > /dev/null 2>&1 ||
		die "Node.js is not installed (or not on PATH). Install Node.js 24+ from https://nodejs.org and re-run."
	local version major
	version="$(node --version)"
	version="${version#v}"
	major="${version%%.*}"
	if ((major < 24)); then
		warn "Node.js 24+ is recommended; found v$version. The build may still work, but 'npm test' needs a Node that runs TypeScript directly."
	fi
}

# The Elgato Maker CLI provides the 'streamdeck' command (link/restart/pack/dev).
assert_streamdeck_cli() {
	command -v streamdeck > /dev/null 2>&1 && return
	checked "Installing the Elgato Maker CLI (npm install -g @elgato/cli)" npm install -g @elgato/cli
	hash -r
	command -v streamdeck > /dev/null 2>&1 ||
		die "The 'streamdeck' command is still not on PATH. Open a new terminal and re-run this script."
}

# On macOS, Stream Deck ignores restart requests unless developer mode is on,
# and the CLI reports success either way. Turning it on is idempotent.
assert_developer_mode() {
	checked "Enabling Stream Deck developer mode (needed to restart plugins)" streamdeck dev
}

plugin_path() {
	printf '%s/%s' "$PLUGINS_DIR" "$SD_PLUGIN"
}

is_linked() {
	[[ -L "$(plugin_path)" ]]
}

assert_linked() {
	is_linked && return

	# A real folder here is a copy installed from a .streamDeckPlugin file or
	# the Marketplace. It has the same UUID, so it has to go before the link
	# can take its place — and removing it is the user's call, not this
	# script's.
	if [[ -e "$(plugin_path)" ]]; then
		die "Snap Launcher is already installed in Stream Deck as a normal plugin, which blocks the dev link. Uninstall it in Stream Deck (Preferences → Plugins), or run 'streamdeck unlink $PLUGIN_ID --delete', then re-run this task."
	fi

	# Stream Deck loads the linked folder immediately, so make sure there is a
	# built bundle in it before creating the link.
	if [[ ! -f "$REPO_ROOT/$SD_PLUGIN/bin/plugin.js" ]]; then
		checked "Building the plugin bundle" npm run build
	fi
	checked "Linking $SD_PLUGIN into Stream Deck" streamdeck link "$REPO_ROOT/$SD_PLUGIN"
}

cd "$REPO_ROOT"
assert_node

if [[ "$SKIP_INSTALL" == false && "$TASK" != "restart" ]]; then
	checked "Installing npm dependencies" npm install
fi

case "$TASK" in
	build)
		checked "Building the plugin bundle" npm run build
		step "Done. Next: './dev.sh link' to install into Stream Deck, or './dev.sh watch' for the dev loop."
		;;
	link)
		assert_streamdeck_cli
		checked "Building the plugin bundle" npm run build
		assert_linked
		assert_developer_mode
		step "Done. The plugin now runs from this repo; after future builds run './dev.sh restart' (or use './dev.sh watch')."
		;;
	watch)
		assert_streamdeck_cli
		assert_linked
		assert_developer_mode
		step "Watching for changes - every save rebuilds and restarts the plugin. Ctrl+C to stop."
		# Not checked: Ctrl+C ends the watcher with a non-zero exit code, which
		# is not a failure.
		npm run watch || true
		;;
	pack)
		assert_streamdeck_cli
		checked "Building the plugin bundle" npm run build

		debug="$(node -e 'const m = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); process.stdout.write(String(m.Nodejs?.Debug ?? ""))' "$REPO_ROOT/$SD_PLUGIN/manifest.json")"
		if [[ "$debug" != "disabled" ]]; then
			warn "manifest.json has Nodejs.Debug = '$debug'. Set it to 'disabled' before publishing a release."
		fi

		packed="$REPO_ROOT/$PLUGIN_ID.streamDeckPlugin"
		if [[ -e "$packed" ]]; then
			step "Removing the previously packed file"
			rm -f "$packed"
		fi
		checked "Packing the release installer" streamdeck pack "$SD_PLUGIN"
		step "Packed: $packed"
		step "Double-click that file on the TARGET machine to install. Don't install it on THIS machine while the dev link is active (same UUID)."
		;;
	restart)
		assert_streamdeck_cli
		assert_developer_mode
		checked "Restarting the plugin" streamdeck restart "$PLUGIN_ID"
		;;
esac
