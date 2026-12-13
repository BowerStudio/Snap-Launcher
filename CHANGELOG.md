# Changelog

All notable changes to the **Snap Launcher** Stream Deck plugin are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/), and the project aims
to follow [Semantic Versioning](https://semver.org/).

## [1.6.2] — Released 2026-12-13

### Fixed

- **Launch & Position keys work on macOS again.** Since 1.6.0, every press on a Mac failed at the
  last step with _Can't find variable: CFG_: the app opened or came forward, but its window was
  never positioned and the key showed the alert. Keys that open a file, and capturing a file's
  window, failed the same way. Windows was not affected.
- **Fixed-size windows land in the right corner on macOS.** An app that can't be resized, such as
  Calculator, was left at the top-left of its zone, so a top-right or bottom-right key put it in
  the middle of the screen. It now keeps to the screen edges its zone touches, sitting flush in
  the corner, and is centred along a half or a full-screen zone. A centred custom position
  re-centres it at the size it kept.
- **Works with macOS 27.3's new app permissions.** macOS 27.3 moved the permission Stream Deck
  needs to move other apps' windows out of _Accessibility_ and into **System & App Protection
  Override**, where it is granted app by app. A key whose app wasn't in Stream Deck's list showed
  the alert after waiting out its full wait time, with a message saying the app had no window, and
  a Close App key reported success without closing anything. The key now fails straight away and
  names the app to add. When Stream Deck has no permission at all, the message now points to
  System & App Protection Override on macOS 27.3 and later, and says to add Stream Deck with **+**,
  since macOS no longer lets Stream Deck ask.
- **The reason a press failed is always shown.** A Launch & Position key's _Status_ line was only
  visible in custom-position mode, so a key in the default snap-zone mode showed the alert with no
  explanation. It now shows in every mode.

### Added

- **A dialog that walks you through the macOS permission.** When a key fails because Stream Deck
  isn't allowed to control the app, Snap Launcher shows the steps to fix it — naming the app, and
  whether to add Stream Deck itself or just the app to its list — with an **Open Settings** button
  that goes straight to the right page. It shows one at a time, stays out of the way while macOS
  is asking about an app set to _Ask First_, and after **Not Now** stays quiet for ten minutes for
  that app. macOS doesn't let an app add itself to the list, so this is as far as it can go.
- **macOS permission section in the key settings**, with a button that opens the right Privacy &
  Security page.

## [1.6.1] — Released 2026-11-27

### Changed

- **Long key titles wrap onto lines.** When a key is titled with an app's or file's name that is
  too wide for one line, the name is now broken onto lines instead of running off both edges of
  the key: between words where possible, then at a hyphen, underscore, dot or capital letter
  inside a long word (`Epic Games Launcher` becomes `Epic Games` / `Launcher`), and only as a last resort
  in the middle of a word. Up to three lines; a name longer still ends with an ellipsis. Keys
  titled before this pick it up the next time Stream Deck starts, and a Title you type yourself
  is never touched.

## [1.6.0] — 2026-11-23

### Added

- **Centre a window on a display.** Custom position has a new _Placement_ option, **Centre on a
  display at the width and height below**. Pick the display, set the size (or capture it from the
  app's window), and every press centres the window on that display's usable area at that size —
  worked out fresh each time, so it stays centred through resolution and monitor changes. A
  window bigger than the display is placed at its top-left so the title bar stays on screen. The
  key settings preview where the window will land. Works on Windows and macOS.
- **Open any file, not just an app.** _Browse for a file_ in a Launch & Position key now accepts
  any file — a text file, image, video, PDF, Unreal Engine `.uproject`, Blender scene — and
  pressing the key opens it in its default app, as if you had double-clicked it. The window is
  recognised by the file's name in its title bar, so it is snapped, centred, captured, minimized
  and reused on the next press like an app's window, and the key takes the file's name and the
  icon of its file type. _Title contains_ and the _Process name_ override cover apps that don't
  show the file name; slow-loading projects need a longer _Wait_. Arguments are passed to apps
  only. Works on Windows and macOS. The Close App action is unchanged and still picks an app.

## [1.5.0] — 2026-11-07

### Added

- **Choose the key's icon.** A new _Choose icon…_ button under **Key image** in a Launch &
  Position key lists every icon the plugin can find for the app, and the one you click becomes
  the key's image. For a Steam game that's Steam's own icon, each executable and `.ico` in the
  install folder, and Steam's library icon; for an ordinary app, its shortcut's icon, any `.ico`
  beside it and its other executables. The choice stands until you pick a different app, and
  _Auto_ goes back to the automatic choice.

### Fixed

- **Steam games get the icon of the executable Steam actually launches** (Windows). It is now
  read from Steam's own records (`appcache\appinfo.vdf`) instead of guessed from the game's
  name, so games whose executable is named nothing like the game — _Rock of Ages 2_ ships
  `ROA2.exe` — get their full-size icon. Anti-cheat launchers Steam starts in front of a game
  are skipped (Battlefield 6's carries EA's logo, not the game's). If Steam's records are
  missing or in a format the plugin doesn't recognise, it falls back to the previous search.
- **Executables named without a publisher or series prefix are recognised** (Windows).
  _Tom Clancy's The Division_ ships `thedivision.exe`; it now matches as a run of the game's
  whole words, so the key gets the 256px icon rather than a blurry 32px one.
- **Steam games whose executable carries no icon now get one** (Windows). _Atom Zombie Smasher_
  had no icon at all: when nothing else is found, the key uses the small icon Steam shows beside
  the game in its library.
- **Steam game names containing a typographic apostrophe** (’) no longer break icon lookup
  and launching on Windows.

Keys that found no icon under an earlier version look again automatically; keys that already
have an icon keep it — use _Choose icon…_ to switch to a better one.

## [1.4.0] — 2026-11-06

### Added

- **Start minimized.** A new _Start minimized_ option in the **Positioning** dropdown launches
  the app and minimizes its window as soon as it appears, instead of snapping it into place.
  An already-running window is minimized too. On Windows the app is also asked to start
  minimized, so apps that honour the request never flash up; on macOS it is launched in the
  background so it doesn't take focus.
- **Position apps running as administrator** (Windows). Task Manager and other elevated apps
  can now be snapped, moved and minimized like any other. Windows won't let Stream Deck do
  that itself, so a new _Apps running as administrator_ section in a Launch & Position key
  sets up a small helper, once, with your permission: a helper program in Program Files and
  a scheduled task that runs it with administrator rights when the plugin asks. It accepts
  only "minimize this window" and "move this window here", and is used only for windows the
  plugin can't move itself. **Remove helper** in the same section undoes it.

### Fixed

- **Steam games picked from _Choose from: Steam games_ now get their icon** on Windows. The
  key image comes from Steam's own icon for the game — the one on the desktop shortcut Steam
  offers to create — instead of guessing which executable in the install folder is the game's,
  which failed whenever the executable's name didn't match the game's (Battlefield 6 ships
  `bf6.exe`). The install-folder search remains as a fallback, and now compares names ignoring
  spaces, punctuation and symbols, so `ReadyOrNot.exe` is recognised as "Ready or Not".
- **Apps running as administrator** (Task Manager, for one) no longer report a successful
  press when their window didn't move. Windows blocks a non-elevated process from moving,
  resizing or minimizing an elevated app's window; without the new administrator helper the
  key now fails with a message saying so, instead of silently leaving the window where it was.

## [1.3.0] — 2026-08-04

### Added

- **Automatic key images.** A _Launch & Position_ key now shows the app's own icon, alongside
  the auto-title it already applied. Nothing to configure — pick an app and the key takes its
  icon.
    - On Windows the icon is looked for in three places, best first: the icon named by the
      app's Start Menu shortcut, a `.ico` shipped under the folder holding its executable
      (including several levels down, where Electron apps bury theirs), and finally **the icon
      compiled into the executable itself**. That last one is what answers for most Windows
      apps, which ship no icon file at all. On macOS the icon comes from the `.icns` inside the
      app bundle.
    - **Steam games** are searched in their install folder — any icon file in it, then the icon
      inside whichever of the game's executables its name ties it to.
    - **Microsoft Store apps** get an automatic icon too, Windows only (Store apps don't exist on
      macOS). With no executable to search, the icon comes instead from the artwork the app
      itself declares for its app-list entry — the plain glyph, not a light-background or
      high-contrast version — so a Store key looks the same as any other. An app that declares no
      usable artwork is treated like any other miss: the key just keeps its own image.
    - An icon file is only used when its name ties it to the app: the executable's name, a
      conventional one like `app.ico` or `icon.ico`, a shared prefix, or a shared word. Folders
      shared by many programs — `Windows`, `System32`, `Program Files`, and the like — are not
      searched at all, and go straight to the executable. Between them, a key never ends up
      wearing some other program's logo.
    - Icons are read at full resolution, including the 256-pixel artwork modern apps ship, with
      transparency intact, then rendered to a PNG at key resolution and stored with the key so
      it survives a Stream Deck restart without touching the disk again. **Drop your own image
      on the key and it wins**, exactly as it does over the auto-title.
    - The Property Inspector shows a **Key image** line saying which file the icon came from, or
      why none was used.

### Fixed

- An app that could not be identified at all — a Microsoft Store package that is no longer
  installed, and now an uninstalled Steam game — reported a raw PowerShell error including
  script paths and stack noise. It is now the same one-line message every other failure gets.
  A **Close App** key in that situation now reports "nothing to close", which is what the
  action means everywhere else, rather than an error.

## [1.2.0] — 01-08-2026

### Added

- **macOS support.** Snap Launcher now runs on macOS 13+ as well as Windows, from a single
  cross-platform plugin. Both actions work the same way on either OS: launch or focus an app,
  snap its window to a zone or a captured rectangle across multiple displays, and close or
  force-quit it.
    - Apps are picked from `/Applications`, `/System/Applications`, and `~/Applications`
      (including one level of subfolders), or from anything with an open window, or by browsing
      for an `.app` bundle. Keys remember an app by its **bundle identifier**, so they keep
      working after the app is updated, renamed, or moved.
    - Displays are enumerated with their true arrangement, including displays placed above or
      to the left of the primary. Work areas exclude the menu bar and Dock, so a full-screen
      zone never covers either — including when the Dock auto-hides or is moved.
    - **Accessibility permission is required** to control windows. When it hasn't been granted,
      keys report exactly which permission is missing and where to grant it, instead of a raw
      scripting error. Granting it takes effect on the next key press, with no restart.
    - You are never asked to approve individual applications: apps are launched with `open` and
      their windows driven through System Events, so macOS asks once rather than
      "Stream Deck wants to control …" for every app you configure.

- **Steam games.** A new **Steam games** source in the **Choose from** picker lists every game
  installed in your Steam libraries — all library folders, not just the one Steam lives in —
  on both Windows and macOS. It works on _Launch & Position_ and _Close App_ keys alike.
    - Pressing the key launches the game **through Steam**, exactly like clicking Play: the
      client starts first if it isn't running, and the game's own launch options, cloud saves,
      controller config, and overlay all apply. Anything in **Arguments** is passed on top of
      them. Pointing a key at a game's `.exe` does none of that, and some games refuse to run
      that way at all.
    - A key stores the game's **Steam app id**, so it keeps working when the game is updated,
      verified, or moved to another library folder or drive. A game that has been uninstalled
      is reported by name rather than failing obscurely.
    - **Windows are matched by the game's install folder**, since a game's executable name is
      the developer's choice and can change with an update — the same approach already used for
      Microsoft Store apps and their package location. Snap zones, captured rectangles, virtual
      desktops, and closing or force-quitting all work on a game as they do on any other app.
    - **A game that isn't being positioned is no longer waited for.** Games can spend minutes in
      Steam's bootstrap, shader compilation, and anti-cheat checks; with **Positioning** set to
      _Don't move the window_ the key reports success as soon as Steam has been handed the game,
      instead of failing on a timeout that meant nothing.

### Changed

- All OS work now goes through a platform backend interface, with the existing PowerShell
  implementation moved behind it unchanged. Windows behavior — including virtual desktops,
  Microsoft Store apps, DPI handling, and invisible-border compensation — is unaffected, and
  existing keys keep working with their saved settings untouched.
- The Property Inspector adapts to the host platform: the **Virtual desktop** section is
  hidden on macOS (Spaces expose no public API for it), the file browser offers the right
  file types for the platform, and platform-specific help text is swapped. A virtual-desktop
  value configured on Windows is preserved, not cleared, when the key is opened on a Mac.
- Monitors are labelled from their arrangement position rather than their device name, since
  macOS display identifiers are opaque numbers.

## [1.1.0] — 30-07-2026

### Added

- **Visual window-position picker.** On a _Launch & Position_ key, the **Window position**
  section's _Monitor & snap zone_ mode is now point-and-click instead of two dropdowns:
    - A **to-scale map of your monitors**, arranged just like your real desktop — click the
      display you want the window on. Portrait monitors, and displays placed to the left of or
      above the primary, are drawn in their true relative positions.
    - A **Display dropdown** that stays in sync with the map, so you can pick either way.
    - A **picture of the screen you aim at** to choose the zone: hover an **edge** for a half,
      a **corner** for a quarter, or the **centre** for full screen, then click. A live preview
      follows the cursor, and the saved zone stays highlighted.

    No more mapping "Top-right quarter" in your head — you see exactly where the window will go.

### Unchanged

- The nine snap zones and all window-positioning behaviour are identical, so **existing keys
  keep working with no reconfiguration**. This release only changes how you _choose_ the
  monitor and zone.

## [1.0.0] — Initial release

A Windows Stream Deck plugin that launches (or focuses) an app and snaps its window into place
with a single key press. Works with classic desktop apps (`.exe` / `.lnk`) and Microsoft Store
apps, across multi-monitor layouts — including monitors positioned to the left of or above the
primary (negative coordinates).

### Launch & Position

- Launch an app, or **focus and reposition** it if it's already running.
- **Snap zones** — full screen, left/right halves, top/bottom halves, or the four quarters —
  worked out against the monitor's work area on every press, so they survive resolution,
  scaling, and layout changes. Target any monitor, or "Primary monitor" to follow the current
  primary; a disconnected monitor falls back to the primary instead of failing.
- **Custom position** — capture an app's current window rectangle (or type X / Y / Width /
  Height) and restore it exactly, round-tripping across mixed-DPI monitors.
- **Don't move the window** — use the key as a plain launcher / focuser.
- **Virtual desktops (Windows 11)** — run the app on a named desktop, created and switched to
  on press; a window already open elsewhere is moved across.

### Close App

- Close an app's windows **gracefully** (like clicking ✕, so unsaved-work prompts still
  appear), **close then force-quit** after a grace period, or **force-quit immediately**.
- Pressing the key when the app isn't running counts as success.

### Choosing an app

- Pick from **Running apps**, **Installed apps** (Start Menu programs plus Microsoft Store
  packages), or **Browse for a file**. Keys auto-title with the app's name.

### Advanced

- **Title contains** and **Process name** filters for disambiguating multi-window apps.
