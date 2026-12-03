# Windows Validation Runbook

This runbook is for a coding agent (Codex) working in this repository on a Windows 10 or Windows 11 machine. The goal is to validate the Windows support added on the `feat/windows` branch, fix what is broken, and report the results.

Everything on this branch was written and tested on macOS. The Windows code paths have only been exercised by unit tests that simulate `win32`. You are the first real Windows run, so expect some failures. Finding and fixing them is the job.

## Ground Rules

Read `AGENTS.md` first. These rules from it apply to every change you make:

- Do not add code comments of any kind.
- Keep modules small and focused, and use strict types.
- Do not lower snapshot byte limits or add media-size rejection. Large snapshot save, export, import, and open must keep working.

Rules specific to this work:

- **Do not change macOS behavior.** Every Windows fix must sit behind the existing platform helpers: `isWindows(platform)` in `apps/desktop/platform.mjs`, and `host_platform.is_windows()` in `packages/runtime/python/src/uvpython_service/host_platform.py`. Helpers take an injectable `platform` argument, so add a unit test that passes `'win32'` for each fix.
- **Keep the file-replacement invariants.** Off Windows, `replaceFile` in `apps/desktop/replace-file.mjs` is a single plain `rename`, and `removeFileAndStaleCopies` is a single forced `rm`. Neither takes a lock, reads a directory, or touches the journal. On Windows the design is:
  - Each target gets a per-file lock (`file-target-lock.mjs`).
  - If the first renames fail, the old target is moved aside to `.<name>.<16 hex>.stale`.
  - A stale file is only ever put back with link-then-remove, never renamed over an existing file (`stale-replaced-files.mjs`).
  - A journal of in-flight replacements lives in userData (`replace-journal.mjs`), and startup settles anything left over.

  This code went through three review rounds to close data-loss races. If you change it, re-check every crash point and every concurrent interleaving, and add tests.
- **Never spawn `npm` or `electron-forge` directly.** Use `resolveNpmInvocation` and `resolveForgeInvocation` from `scripts/lib/command-invocation.mjs`.
- `AGENTS.md` describes Computer Use with a macOS app path. On Windows, the dev Electron binary is `node_modules\electron\dist\electron.exe`, and the packaged app is `out\The Institute-win32-x64\TheInstitute.exe`.
- Commit fixes in small, focused commits using the existing Conventional Commit style (`fix(desktop): ...`, `fix(runtime-python): ...`). Do not push or open pull requests unless the user asks.
- If a fix needs a product decision (installer type, code signing, window chrome, arm64), stop and record it in the report instead of choosing.

## What Changed on This Branch

Read `git log dev..feat/windows` for the full list. In summary:

| Area | Change | Key files |
| --- | --- | --- |
| Python backend | Cross-platform file lock instead of `fcntl`; Jimeng Canvas CLI installs through `install.ps1` on Windows; subprocess output decoded as UTF-8 with no console window; directory fsync skipped on Windows | `uvpython_service/file_lock.py`, `jimeng_canvas_installer.py`, `subprocess_options.py`, `jimeng_canvas_cli.py`, `jimeng_canvas_jobs.py` |
| Python scripts | Dev server and PyInstaller build run through Node instead of POSIX env prefixes; venv health check understands `Scripts\python.exe` | `apps/python-backend/scripts/*.mjs` |
| Command spawning | `npm` and Forge launched without relying on `.cmd` shims | `scripts/lib/command-invocation.mjs` |
| Secure backend | Direct-run check compares file URLs correctly on Windows | `apps/secure-backend/src/server.mjs` |
| File replacement | Retry, move-aside, no-clobber restore, per-target lock, journal, startup sweep | `apps/desktop/replace-file.mjs`, `stale-replaced-files.mjs`, `file-target-lock.mjs`, `replace-journal.mjs` |
| Processes | Backend spawned with `windowsHide`; shutdown kills the process tree with `taskkill /T /F` | `apps/desktop/process-tree.mjs`, `main.mjs`, `scripts/dev.mjs` |
| Window and menu | Visible native menu bar on Windows 10 and 11 with File, Edit, View, History, Window and Help | `apps/desktop/application-menu.mjs`, `main.mjs` |
| Security | Renderer navigation check uses `fileURLToPath` and a case-insensitive comparison on Windows | `apps/desktop/security.mjs` |
| Installer | Squirrel startup events handled before the single-instance lock; AppUserModelId `com.squirrel.TheInstitute.TheInstitute` | `apps/desktop/squirrel-startup.mjs` |
| Packaging | Squirrel and zip makers, `icon.ico`, `package:win` and `make:win`, post-package verification | `apps/desktop/forge.config.mjs`, `scripts/package-win-app.mjs`, `scripts/verify-win-app.mjs` |
| CI | `windows-latest` job running tests, typecheck, and `make:win` | `.github/workflows/checks.yml` |

Decisions already made, which you should not change without asking:

- The installer is Squirrel plus a portable zip.
- Builds are unsigned.
- Only x64 is supported.
- The window uses the native Windows frame.
- Windows 10 and 11 use the native menu bar for snapshot and desktop commands.
- Trial builds are macOS only.

## Phase 0: Environment

Record each of these in the report:

1. Windows edition and build: `winver`, or `[System.Environment]::OSVersion` in PowerShell.
2. System locale and active code page: `Get-WinSystemLocale` and `chcp`. If possible, also test with a Chinese system locale (Beta UTF-8 option off), because the Jimeng audience uses it.
3. Whether the user profile path contains spaces or non-ASCII characters.
4. Tool versions: `node -v` (must be 24), `npm -v`, `uv --version` (CI uses 0.12.18), `git --version`.
5. Long paths. Check `git config --system core.longpaths` (should be `true`) and the OS setting `Get-ItemProperty HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem -Name LongPathsEnabled`. Note the value; do not change the OS setting without asking the user.

If a prerequisite is missing, tell the user what to install rather than installing system-wide software yourself.

## Phase 1: Install, Unit Tests, Typecheck

Run these from the repository root in PowerShell:

```powershell
git switch feat/windows
npm ci
npm -w @canva-banana/python-backend run sync
npm test
npm run typecheck
npm run lint
```

What to expect:

- `npm test` and `npm run typecheck` must pass. On macOS they pass with 301 desktop tests, 349 Python tests, 5 web tests, and 2216 workspace tests.
- `npm run lint` fails with 11 errors in `packages/workspace/src` (`no-redeclare`, `import/no-duplicates`). These errors are on `dev` already and do not come from this branch. Do not fix them as part of this work; just note whether the count matches.
- If `uv sync` fails with path-length errors, record the failing path and whether `LongPathsEnabled` was on.

Treat any test failure as a real finding. Common causes:

- POSIX path literals in tests
- file mode bits
- symlinks that need Developer Mode
- line endings
- assumptions about `/tmp`

Fix the test or the code, whichever is wrong. Prefer building expected paths with `path.join` or `path.resolve` over skipping a test. Only skip a test when the behavior it checks does not exist on Windows.

These tests are written to exercise real Windows file semantics. Look at them closely:

- `apps/desktop/replace-file.test.mjs`, the test "replaces a target held open while keeping the old bytes readable through the handle". It shows whether replacing a file the app has open succeeds directly or falls back to move-aside.
- `apps/desktop/replace-file.test.mjs`, the concurrent-writers test.
- `packages/runtime/python/tests/test_file_lock.py::test_second_handle_waits_until_first_releases`.

Run the replace tests on their own with verbose output and record which path was taken:

```powershell
npm -w @canva-banana/desktop exec -- vitest run replace-file.test.mjs stale-replaced-files.test.mjs replace-file-recovery.test.mjs --reporter verbose
```

## Phase 2: Development Mode

```powershell
npm run dev:desktop
```

Check each of these:

- [ ] Four processes start: the Vite renderer on port 3000, the Python backend on 8000, the secure backend on 8787, and Electron. A window opens.
- [ ] No extra console windows appear.
- [ ] Press Ctrl+C in the terminal. Then confirm nothing is still listening:

  ```powershell
  Get-NetTCPConnection -State Listen -LocalPort 3000,8000,8787 -ErrorAction SilentlyContinue
  ```

  It must return nothing. Also check `Get-Process python, uv, node, electron -ErrorAction SilentlyContinue` for leftovers that belong to this project.
- [ ] Run `npm run dev:desktop` a second time straight away. It must start without "port in use" errors.
- [ ] Run `npm run dev:desktop` twice more. The second Python run must not rebuild `apps\python-backend\.venv`, which shows the venv health check accepts the Windows layout.

## Phase 3: Packaging

```powershell
npm run package:win
npm run make:win
```

Check each of these:

- [ ] `package:win` finishes, and its verification step passes. That step checks that `TheInstitute.exe`, `app.asar`, `resources\web\index.html`, and `resources\python-backend\canva-banana-python-backend.exe` exist, and that the bundled backend answers on `/health`.
- [ ] `make:win` creates `out\make\squirrel.windows\x64\TheInstituteSetup.exe` and a zip under `out\make\zip\win32\x64\`.
- [ ] Record the installer size and how long the PyInstaller step took.
- [ ] If PyInstaller or `electron-winstaller` fails, capture the full error. Path-length problems inside `resources\python-backend\_internal` are a known risk.

## Phase 4: Installed App

Some steps here need a person to click through the app. Do the command-line checks yourself and list the GUI checks for the user, unless you have a working computer-use tool, in which case do them and capture screenshots.

### Install and launch

- [ ] Run `TheInstituteSetup.exe`. Note any SmartScreen warning; it is expected because the build is unsigned.
- [ ] The app launches once (not twice), and a Start menu shortcut exists.
- [ ] The taskbar icon is the app icon, and pinning groups correctly.
- [ ] Launch the app a second time. The existing window should come to the front instead of a second window opening.
- [ ] Settings, backups, and chat history are stored under `%APPDATA%\The Institute`.

### Services and processes

- [ ] No console window appears at launch or during Jimeng and ffprobe calls.
- [ ] Both services report ready (shown in Debug Log and Manage Keys) within 45 seconds on a cold start with Defender active.
- [ ] No Windows Firewall prompt appears. The services bind to loopback only.
- [ ] Quit the app. Task Manager must show no `canva-banana-python-backend.exe` or `dreamina-canvas.exe` left running. Relaunching straight away must work.
- [ ] Manage Keys: saving and clearing a key updates `%APPDATA%\The Institute\.env.local`, the services restart, and the window reloads.

### Snapshots (highest risk)

- [ ] Export a snapshot that contains media, then let autosave run several times.
- [ ] Open an existing `.bcsnap`, edit it, and let autosave write back to the same file while its media is still loading lazily. The save must succeed. Afterwards, look in that folder for `.*.stale` files. There should be none once the snapshot is closed. If any remain, record their names and investigate `retryPendingStaleDeletions`.
- [ ] Check `%APPDATA%\The Institute\replace-journal.json`. It should be missing or contain an empty list when the app is idle.
- [ ] Export and import a multi-gigabyte snapshot, and export a media ZIP.
- [ ] Backups: create one, replace the same backup, restore one while another is being written, delete one, and confirm retention keeps three.
- [ ] Kill the app with Task Manager in the middle of a save, relaunch, and confirm the snapshot and backups are intact.
- [ ] Save into a OneDrive-synced Documents folder, and try a read-only location.

### Jimeng Canvas

- [ ] Run Setup, then Install. It should run `install.ps1` without opening a console window, and `dreamina-canvas.exe` should end up in the `.jimeng-canvas\bin` folder.
- [ ] Sign in, load the catalog, and run one image job end to end: prepare, approve, download.
- [ ] Repeat with a Chinese system locale if possible, and check that Chinese text in CLI output displays correctly.
- [ ] Setting `JIMENG_CANVAS_CLI_PATH` to a custom executable works.
- [ ] If a Group Policy execution policy blocks `-ExecutionPolicy Bypass`, record the error message the app shows.

### Interface

- [ ] On Windows 10 and 11, the menus and native window controls share one row at launch, the canvas hamburger is hidden, and History > Clear Chat History works. Verify the File and View commands and Help > Manage Keys and Change Icon.
- [ ] Alt-modified canvas interactions still work and do not leave keyboard focus stuck in the menu bar. Check the interactions in `useCanvasInteractions.ts`, `useKeyboardShortcuts.ts`, `PromptBarPicker.tsx`, and `useBlindTestMode.ts`.
- [ ] Ctrl+Enter generates, Ctrl+Shift+P works, and Ctrl-click multi-selects.
- [ ] The text context menu offers spellcheck suggestions, and copying to the clipboard works.
- [ ] The microphone permission prompt appears and recording works.
- [ ] Precision touchpad pinch and scroll work in Trackpad Mode.
- [ ] Media downloads go to the Downloads folder with sensible filenames. Names containing `:` or `?` should become `_`.
- [ ] The window renders correctly at 125% and 150% display scaling.

### Uninstall

- [ ] Uninstall from Settings, then Apps. Shortcuts are removed, and no window flashes during the uninstall.

## Phase 5: Report

Write the results to `docs/windows-validation-report.md` and commit it along with your fixes. Use this structure:

```markdown
# Windows Validation Report

## Environment
(Phase 0 results)

## Summary
(pass/fail counts per phase, top issues, overall verdict)

## Results
| Phase | Check | Result (pass/fail/blocked/not run) | Notes |

## Fixes Made
(commit hash, one line on the problem, one line on the fix, tests added)

## Open Issues
(each with steps to reproduce, the error text or log excerpt, a suspected cause with file:line, and a suggested fix)

## Needs a Human or a Decision
(GUI checks not run, product decisions)

## Replace-File Behavior Observed
(whether replacing an open target succeeded on the first rename or used move-aside, and any stale or journal files seen)
```

Before finishing:

1. Re-run `npm test` and `npm run typecheck`. Both must pass.
2. Confirm `git status` is clean.
3. List your commits with `git log --oneline feat/windows@{u}..HEAD`, or `git log --oneline -20` if there is no upstream.

## Reference: Where Things Live

- Electron main process: `apps/desktop/main.mjs`. It starts in-process services, spawns the Python backend, and owns the menu, windows, and snapshot I/O.
- Platform helpers: `apps/desktop/platform.mjs` and `packages/runtime/python/src/uvpython_service/host_platform.py`.
- Dev orchestrator: `apps/desktop/scripts/dev.mjs`.
- Packaging pipeline:
  1. `apps/desktop/scripts/package-win-app.mjs`
  2. `build-desktop.mjs`
  3. `prepare-package.mjs` (Vite build, PyInstaller through `apps/python-backend/scripts/build-packaged-backend.mjs`, resource staging)
  4. Forge package
  5. `verify-win-app.mjs`
  6. Forge make
- Python backend entry point: `packages/runtime/python/src/uvpython_service/main.py`.
- Pre-existing issue, out of scope: bundled ffprobe does not resolve on any platform (`media.py` imports `ffprobe_binaries`). Without ffprobe on `PATH`, the app falls back to frontend validation.
