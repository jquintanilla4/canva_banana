# Windows Validation Report

## Environment

- Windows 11 Pro 24H2, build 26100.6725.
- System locale zh-CN, active console code page 936.
- User profile `C:\Users\dali` contains neither spaces nor non-ASCII characters.
- Node v24.22.3 and Git 2.41.0.windows.3. npm and uv were unavailable on PATH and in the checked installation directories. CI uses uv 0.12.18.
- System Git `core.longpaths` is `true`. Windows `LongPathsEnabled` is `1`.
- The checkout started clean on `feat/windows` at `0228c60`, matching its upstream. The branch comparison used `origin/dev` because there is no local `dev` ref. No `AGENTS.md` was found in the checkout or its parent directories.

## Summary

| Phase | Pass | Fail | Blocked |
| --- | ---: | ---: | ---: |
| 0. Environment and prerequisites | 1 | 0 | 1 |
| 1. Install and automated checks | 3 | 0 | 6 |
| 2. Development mode | 0 | 0 | 1 |
| 3. Packaging | 0 | 0 | 2 |
| 4. Installed app | 0 | 0 | 1 |

Counts refer to the rows below. Windows support remains unvalidated overall. Two dependency-free checks passed against the repository's replacement code on the real Windows filesystem.

## Results

| Phase | Check | Result | Notes |
| --- | --- | --- | --- |
| 0 | OS, locale, profile, Node, Git and long paths | Pass | Recorded above. |
| 0 | npm and uv availability | Blocked | Neither executable was available to this shell. |
| 1 | Dependency install | Blocked | Requires npm. |
| 1 | Python backend sync and file-lock test | Blocked | Requires npm and uv. |
| 1 | Workspace tests and final rerun | Blocked | Requires npm and installed dependencies. |
| 1 | Typecheck and final rerun | Blocked | Requires npm and installed dependencies. |
| 1 | Lint | Blocked | The runbook's expected 11 errors could not be checked. |
| 1 | Verbose Vitest replacement, stale-file and recovery suites | Blocked | Requires npm and Vitest. |
| 1 | Branch selection | Pass | The requested branch was already checked out. |
| 1 | Open-target replacement smoke check | Pass | Used Node directly with an actual open file handle. |
| 1 | Concurrent replacements smoke check | Pass | Both writes completed and the second queued writer's bytes won. |
| 2 | Desktop launch, shutdown, restart and venv reuse | Blocked | Requires installed dependencies and a synced backend. |
| 3 | Package and bundled backend health | Blocked | Requires npm and uv. |
| 3 | Installer, ZIP, size and PyInstaller duration | Blocked | Requires a successful Windows build. |
| 4 | Installed app checklist | Blocked | No installer was available. |

## Fixes Made

No source changes, added tests or commits.

## Open Issues

In PowerShell, `npm -v` and `uv --version` returned command-not-found errors. The Node runtime's bin directory contains `node.exe` without npm, and uv was unavailable in the checked locations. These are host prerequisite blockers. Install or expose a Node 24 distribution with npm and uv 0.12.18 on PATH, then run the install and sync steps.

## Needs a Human or a Decision

Provide npm and uv on PATH. The installed-app checks remain pending, including install and launch, services, Manage Keys, snapshots and backups, Jimeng Canvas, keyboard and input behavior, scaling, and uninstall. No product decision came up.

## Replace-File Behavior Observed

With the target held open for reading, all three direct renames returned `EPERM`. Moving the original aside and renaming the replacement into place both succeeded. The original handle still read the old bytes while the target path read the new bytes. After replacement, the temporary directory contained only the target and the configured journal returned no pending targets. The concurrent-writer check also left only the target and no pending journal targets.
