# Windows Validation Report

## Environment

- Windows 11 Pro 24H2, build 26100.6725.
- System locale zh-CN, active console code page 936.
- User profile `C:\Users\dali` contains neither spaces nor non-ASCII characters.
- Node 24.22.3, npm 11.19.1, uv 0.12.18, uv-managed CPython 3.12.14 and Git 2.41.0.windows.3. Node, npm and uv are on the Windows user PATH. The bootstrap dependency install used npm 11.13.0 with the same Node version. The final tests and builds used npm 11.19.1.
- System Git `core.longpaths` is `true`. Windows `LongPathsEnabled` is `1`.
- Validation started on `feat/windows` at `0228c60`. The branch comparison used `origin/dev` because there is no local `dev` ref. No `AGENTS.md` was found in the checkout or its parent directories.

## Summary

| Phase | Pass | Fail | Not run |
| --- | ---: | ---: | ---: |
| 0. Environment and prerequisites | 2 | 0 | 0 |
| 1. Install and automated checks | 8 | 1 | 0 |
| 2. Development mode | 3 | 0 | 1 |
| 3. Packaging | 2 | 0 | 0 |
| 4. Packaged and installed app | 1 | 0 | 1 |

Counts refer to the rows below. The full test suite, typecheck, development restart, Windows packaging and portable-app smoke check passed. The installer and interactive workflows still need validation.

## Results

| Phase | Check | Result | Notes |
| --- | --- | --- | --- |
| 0 | OS, locale, profile, Node, Git and long paths | Pass | Recorded above. |
| 0 | npm and uv availability | Pass | Installed and verified under the Windows user account. |
| 1 | Branch selection | Pass | The requested branch was already checked out. |
| 1 | npm ci | Pass | Installed 681 packages. |
| 1 | Python backend sync | Pass | Installed 45 packages in the Windows virtual environment. Large wheel downloads retried before completing. |
| 1 | Full npm test and final rerun | Pass | Desktop 317 passed and 5 skipped. Python 338 passed and 11 skipped, including a pass for the concurrent file-lock test. Web 5 passed. Secure runtime 53 passed. Workspace 2,216 passed. The root script runs the secure runtime suite twice. |
| 1 | Typecheck and final rerun | Pass | Workspace build and both TypeScript checks completed. |
| 1 | Lint | Fail | 11 errors and 6 warnings in workspace files unchanged from `origin/dev`, after excluding `.windows-tools.local/**`. |
| 1 | Verbose replacement and recovery suites | Pass | 52 tests passed across all three requested files. |
| 1 | Open-target replacement smoke check | Pass | Ran with an actual open file handle. See below for the rename results. |
| 1 | Concurrent replacements smoke check | Pass | Both writes completed and the second queued writer's bytes won. |
| 2 | Desktop development startup | Pass | The renderer on 3000 and the backends on 8000 and 8787 returned HTTP 200. Electron loaded the renderer and made backend requests. |
| 2 | Ctrl+C and cleanup | Pass | Windows cmd requested batch termination confirmation. After confirming, the three ports were free and the process inventory showed no project dev processes after the first stop. The three ports were free after the second stop as well. |
| 2 | Immediate restart and virtual environment reuse | Pass | Second startup reached the renderer and backends without a port conflict. uv checked 45 packages in 1 ms and the virtual environment retained its original creation time. |
| 2 | Additional restart repetitions and visual console check | Not run | Two development launches were completed. Extra console windows were not visually inspected. |
| 3 | Standalone package:win and bundled backend health | Pass | Forge produced the x64 app and its verifier received HTTP 200 from the bundled Python backend. PyInstaller took about 17 to 18 seconds. |
| 3 | make:win | Pass | Squirrel installer 200,089,600 bytes. Portable ZIP 203,424,040 bytes. The first attempt hit a network error. The successful retry used a temporary loopback mirror serving the verified official Electron archive and checksum file. |
| 4 | Packaged executable smoke check | Pass | With a temporary profile, the native window and both loopback health endpoints were ready in 1.3 seconds. A second launch exited successfully and the original window remained. Closing the window stopped the packaged Python backend. |
| 4 | Squirrel installation and interactive checklist | Not run | The installer was built. Installation, uninstall and interactive workflows remain to be validated. |

## Fixes Made

No application code or test changes. Installed the missing Windows user tools and completed repository dependency setup.

## Open Issues

- `npm run lint -- --ignore-pattern '.windows-tools.local/**'` returned 11 errors and 6 warnings under `packages/workspace/src`. The errors include accessibility rules and duplicate declarations. The warnings are duplicate imports. The affected files and lint configuration match `origin/dev`. The runbook leaves these findings outside the Windows validation scope.
- The first `npm run make:win` stopped at Forge's copying-files step with `TypeError: fetch failed`. The failure surfaced through `apps/desktop/scripts/package-win-app.mjs:37` and `apps/desktop/scripts/package-cli.mjs:56`. The observed issue was intermittent access to Electron release assets. The retry completed from verified release bytes, and a subsequent standalone `package:win` passed with the default release URL. No source fix was needed.
- The development renderer received HTTP 502 from the Jimeng catalog. CLI setup, sign-in and a live image job were outside the smoke check. Recheck the catalog after completing Jimeng setup before classifying it as a Windows defect.

## Needs a Human or a Decision

The installer checks cover SmartScreen, Start menu and taskbar integration, settings location and uninstall. The interactive checks cover Manage Keys, large snapshots and backups, crash recovery during save, OneDrive, Jimeng Canvas, menus and keyboard shortcuts, microphone and touchpad, downloads and display scaling. No product decision came up.

## Replace-File Behavior Observed

With the target held open for reading, all three direct renames returned `EPERM`. Moving the original aside and renaming the replacement into place both succeeded. The original handle still read the old bytes while the target path read the new bytes. After replacement, the temporary directory contained only the target and the configured journal returned no pending targets. The concurrent-writer check also left only the target and no pending journal targets.
