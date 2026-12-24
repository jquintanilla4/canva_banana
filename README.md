# Canva Banana

_Canva Banana is still in active development, so you may run into bugs._

Canva Banana is a creative workspace for making and editing images, videos, and audio with AI. Everything lives on one large canvas, so you can keep your source material, experiments, notes, and finished results together.

[License](#license) · [Contributing](CONTRIBUTING.md)

## What You Can Do

- **Create with different AI models:** Generate images and videos, edit existing media, upscale images, animate pictures, and create lip-synced video.
- **Organize everything on one canvas:** Drag in images, videos, and audio, then move and arrange them freely.
- **Edit visual content:** Crop, resize, rotate, transform, duplicate, remove backgrounds, reorder layers, and capture still frames from videos.
- **Draw and take notes:** Use the brush, eraser, free selection, and note tools to mark up ideas directly on the canvas.
- **Work with sound:** Preview audio, view waveforms, and record audio inside the app.
- **Ask for prompt help:** Use the optional AI chat to develop or improve generation prompts.
- **Compare models fairly:** Hide model names with Blind Test Mode when you want to judge results without brand bias.
- **Save complete projects:** Export a `.bcsnap` snapshot containing your media, notes, annotations, and settings. Backups make it possible to return to earlier saved states.
- **Follow generation progress:** View queued and running Fal.ai jobs without leaving your workspace.

## A Simple First Project

1. Drag a file onto the canvas, use the upload control, or start with a written prompt.
2. Choose the kind of result you want and select an AI model.
3. Generate your result. You can continue working while longer jobs run.
4. Move, resize, compare, or edit the results on the canvas.
5. Download individual media files when they are ready.
6. Export a project snapshot if you want to reopen the complete workspace later.

## Running the App

This repository currently contains the source code rather than a one-click installer. The steps below are intended for anyone who wants to run the project on a Mac or in a web browser. You do not need to understand the code, but you will need to install a few development tools and enter commands in the Terminal app.

### Before You Begin

Install:

- [Node.js](https://nodejs.org/) and npm
- [`uv`](https://docs.astral.sh/uv/) for the local video service
- `make`, which is included with Apple's Command Line Tools on macOS

Then open Terminal, move into this project folder, and install the project dependencies:

```bash
npm install
npm -w @canva-banana/python-backend run sync
```

### Easiest Option: Mac Desktop App

Run:

```bash
npm run dev:desktop
```

This one command starts the app and its local services. It waits until everything is ready, then opens the desktop window.

### Windows 10 and 11

The desktop app also runs on 64-bit Windows 10 and 11. Install:

- [Node.js](https://nodejs.org/) 24 and npm
- [`uv`](https://docs.astral.sh/uv/) for the local video service
- [Git for Windows](https://git-scm.com/download/win)

Turn on long path support once, from an administrator PowerShell window, before cloning the project:

```powershell
git config --system core.longpaths true
```

Then install dependencies and start the desktop app from PowerShell or Command Prompt in the project folder:

```powershell
npm install
npm -w @canva-banana/python-backend run sync
npm run dev:desktop
```

The `make` targets in this README use a POSIX shell and are not needed on Windows. Use `npm run dev:desktop` for the desktop app, or `npm run dev:web`, `npm run secure-backend:dev`, and `npm run backend:dev` in separate windows for the browser version.

### Browser Version

Start the web app:

```bash
make dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

AI features that use the local services also need this command running in a second Terminal window:

```bash
make dev-backends
```

## Connecting AI Services

Different features use different AI providers. You only need credentials for the services you plan to use.

| What you want to use | What you need |
| --- | --- |
| Google Gemini image features | `GEMINI_API_KEY` |
| Fal.ai image and video models | `FAL_API_KEY` |
| Canvas assistant | `OPENROUTER_API_KEY`, `DEEPSEEK_API_KEY`, or ChatGPT sign-in on desktop |
| TokenHub GPT Image 2.5 and NanoBanana 2.1 generation and edits | `TOKENHUB_API_KEY` |
| HeyGen prompt timing assistance | `MOONSHOT_API_KEY` |
| Direct Volcengine Seedance 2 | `ARK_API_KEY`, `VOLCENGINE_ACCESS_KEY`, and `VOLCENGINE_SECRET_KEY` |
| TokenHub Seedance 2.0 and 2.5 | `TOKENHUB_API_KEY`. Uploaded frames and references also use `VOLCENGINE_ACCESS_KEY`, `VOLCENGINE_SECRET_KEY`, and your TOS bucket. |
| Jimeng video and Seedream image models | Complete the Jimeng Canvas setup shown inside the app. Available models depend on your account catalog. |

On desktop, open **Manage Keys**. Choose **Add key** to name a key. Open the active key menu to switch, edit, remove or add another key for that service. Existing credentials appear as **Default** until you rename them. Choose **Apply Settings** to use your changes across the app. Removing a key here leaves it valid with the provider.

**Volcengine (Ark)** keeps the Ark API key and upload credentials together under one name. Switching entries switches all three fields. Under **Advanced**, you can set the TOS bucket and region, TokenHub base URL and Jimeng Canvas CLI path. These settings apply across keys.

Development builds keep the active credentials and additional named keys in the local `.env.local` file in plain text. Keep this file private. For browser development, create it in the project folder and add each credential on its own line.

```text
GEMINI_API_KEY=your_key_here
FAL_API_KEY=your_key_here
OPENROUTER_API_KEY=your_key_here
DEEPSEEK_API_KEY=your_key_here
TOKENHUB_API_KEY=your_key_here
```

The canvas assistant starts with **OpenRouter**. To use DeepSeek through OpenRouter, choose a DeepSeek model there. For direct access, add your DeepSeek API key in **Manage Keys** on desktop or set `DEEPSEEK_API_KEY` on the web backend, then select **DeepSeek** in the assistant. Direct access uses DeepSeek V4.1 Flash for images and tool calls. Each route uses its own key and billing account.

On desktop, open the canvas assistant, select **ChatGPT**, and choose **Continue with ChatGPT**. Complete sign-in in your browser and allow plan usage. The app registers as **The Institute**, its desktop name. Choose a model from your account, or switch to **OpenRouter** or **DeepSeek** in the same chat. The selected provider receives the conversation context when you send your next message.

**Manage Keys** lets you connect, switch, or sign out of a ChatGPT account. The desktop app encrypts credentials locally using the operating system’s secure storage. **Manage usage** opens ChatGPT usage settings. Image and video providers still need their own credentials.

Each **Write with AI** node has its own model choice. Open the writing model menu and choose **OpenRouter** (the default), **DeepSeek API**, or **ChatGPT**. ChatGPT uses the same desktop sign-in and plan or credits as the assistant. It stays greyed out while signed out and on the web. Workflows save the model, never the account. If you open a saved ChatGPT node while signed out, sign in or choose a different provider to run it.

Only add the keys you need. Do not share this file or commit it to Git. Fal.ai, Moonshot, OpenRouter, DeepSeek, and TokenHub credentials are handled by the local secure backend instead of being placed in browser-side JavaScript.

## Using the Canvas

### Working with Media

- Select an image to crop, resize, rotate, transform, duplicate, or change its layer position.
- Drag corner handles to scale an image, edge handles to scale one direction, and the top handle to rotate.
- Hold `Shift` while transforming when you do not want the original proportions preserved.
- Select audio or video to play it. Videos can also be turned into still images with frame capture.
- Use the download action to save a selected image, video, or audio file.

### Saving and Reopening a Project

A project snapshot stores the complete workspace in one `.bcsnap` file, including media, notes, annotations, and settings.

- Choose the snapshot export option to save the workspace.
- Press `Cmd/Ctrl + S` or choose `File > Save` to save to the open file at any time. If the project has no file yet, this exports a snapshot instead. Browsers that cannot write to a file, such as Safari and Firefox, download a new copy each time.
- Import a `.bcsnap` file to reopen it.
- After a writable `.bcsnap` snapshot is exported or imported, automatic backups begin for that project.
- Legacy JSON snapshots, including ones renamed to `.bcsnap`, and read-only imports must be exported before autosave can update them.
- Use `File > Backups` or `Storage > Manage backups` to browse and restore backups. Choose Delete on one backup, or check several backups and choose Delete selected. Review the count, estimated space freed and list of copies before confirming. This permanently removes the selected copies and leaves your project file and other backups in place.

Snapshots support large media projects. Saving or opening one may take longer when it contains large videos or many files.

### Blind Test Mode

Blind Test Mode helps you compare AI models without being influenced by their names:

1. Click the spy icon near the bottom-right corner.
2. Model names are replaced with consistent random codenames for the current session.
3. Generate and compare the results.
4. Click the spy icon again to reveal the real model names.

Hold `Option` or `Alt` while clicking the spy icon to use neutral aliases for selected models instead of random codenames.

## Keyboard Shortcuts

### Moving Around

| Shortcut | Action |
| --- | --- |
| `+` or `=` | Zoom in |
| `-` or `_` | Zoom out |
| `.` | Fit the canvas on screen |
| `,` | Zoom to the selected item |
| Hold `Space` | Temporarily pan the canvas while using the selection tool |

### Tools

| Shortcut | Tool |
| --- | --- |
| `V` | Selection |
| `F` | Free selection |
| `H` | Hand/pan |
| `B` | Brush |
| `E` | Eraser |
| `N` | Note |
| `[` | Make the brush or eraser smaller |
| `]` | Make the brush or eraser larger |

### Other Actions

| Shortcut | Action |
| --- | --- |
| `Delete` or `Backspace` | Delete selected items |
| `Shift + Z` | Undo while the canvas is focused |
| `Shift + Y` | Redo while the canvas is focused |
| `M` | Start or stop audio recording |
| `Cmd/Ctrl + S` | Save the project, or export a snapshot if it has no file yet |
| `Cmd/Ctrl + Shift + S` | Export a snapshot |
| `Cmd/Ctrl + Enter` | Submit a focused prompt |
| `Cmd + Option + 1`, `2`, `3` on a Mac, `Ctrl + Shift + 1`, `2`, `3` elsewhere | Open the canvas view, the split view or the node view |

## Troubleshooting

### `vite: command not found`

The project dependencies are missing. Run:

```bash
npm install
```

### An AI feature says credentials are missing

Open the desktop Settings screen or check your `.env.local` file. Make sure you added the credential for that specific provider, then restart the app and local services.

### Seedance or Jimeng is unavailable

Make sure the Python dependencies have been installed:

```bash
npm -w @canva-banana/python-backend run sync
```

Then confirm that the local backends are running. Open **Jimeng Canvas Setup** in the app, install or update `dreamina-canvas`, and sign in. Open the displayed authorization page, enter the short code, and choose **Check Login**. Refresh the model catalog after login. Video and Seedream image models use this Canvas account. Standard and Fast video choices appear when the account catalog provides them.

Desktop Settings accepts an optional **Jimeng Canvas CLI Path** for a manually installed `dreamina-canvas` executable. Leave it blank to use the managed installation. See the [Python service setup](packages/runtime/python/README.md#jimeng-canvas) for host paths and manual setup.

## Developer and Maintainer Reference

### Common Commands

```bash
npm run dev:web
npm run dev:backends
npm run lint
npm run typecheck
npm run test
npm run build
npm run preview
```

- `npm run test` runs all workspace test suites once.
- `npm run test:watch` starts the web test watcher.
- `npm run test:web`, `npm run test:desktop`, `npm run test:secure-backend`, and `npm run test:python-backend` run individual test suites.
- `make web-dev`, `make secure-backend-dev`, and `make backend-dev` start individual parts of the project.

### Local Services

- The secure Node backend runs on `127.0.0.1:8787` by default. It handles Fal.ai, Moonshot, OpenRouter, DeepSeek, and TokenHub requests.
- The Python backend runs on `127.0.0.1:8000` by default. It supports Volcengine and Jimeng workflows.
- Both backends read `.env.local` first and fall back to `.env`. Exported shell variables take priority.
- More Seedance backend details are available in [packages/runtime/python/README.md](packages/runtime/python/README.md).

Optional configuration:

- `SECURE_BACKEND_API_BASE_URL` points the web frontend to another secure backend.
- `SECURE_BACKEND_ALLOWED_ORIGINS` lists trusted browser origins separated by commas.
- `NODE_BACKEND_HOST` and `NODE_BACKEND_PORT` change the secure backend address.
- `TOKENHUB_BASE_URL` optionally overrides the TokenHub API base URL.
- `FAL_API_URL` points the Fal SDK to another proxy.
- `FAL_MODEL_ID` changes the default Fal image model.
- `VOLCENGINE_FFPROBE_PATH` selects a custom `ffprobe` binary.

### Building the Mac App

```bash
npm run build:desktop
npm run package:mac
npm run make:mac
```

- `npm run build:desktop` prepares the desktop resources without opening the app.
- `npm run package:mac` creates the packaged macOS application.
- `npm run make:mac` creates distributable artifacts.
- `npm -w @canva-banana/desktop run start:built` builds and launches the finished desktop app.

### Building the Windows App

Run these on a 64-bit Windows machine. The bundled Python service is built with PyInstaller, which cannot cross-compile, so Windows builds must be made on Windows and Mac builds on a Mac.

```powershell
npm run package:win
npm run make:win
```

- `npm run package:win` creates the packaged app in `out/The Institute-win32-x64/` and checks that `TheInstitute.exe`, the renderer, and the bundled Python service are present and that the service starts.
- `npm run make:win` also creates a Squirrel installer (`out/make/squirrel.windows/x64/TheInstituteSetup.exe`) and a portable zip (`out/make/zip/win32/x64/`).
- Windows builds are not code signed yet, so SmartScreen warns on first launch. Trial builds are only supported on macOS.

### Building a Time-Limited Trial

Regular builds remain unrestricted. To create a packaged trial or trial distributable, pass an exact future expiration timestamp with a timezone:

```bash
npm run package:mac:trial -- --expires-at=2026-09-30T23:59:59-07:00
npm run make:mac:trial -- --expires-at=2026-09-30T23:59:59-07:00
```

The build rejects missing, timezone-free, invalid, or past timestamps. Trial users see the expiration date on every launch, and the app blocks and quits when that instant is reached. A regular build uses the same app identity and user-data location, so it can replace a trial without removing settings, backups, or saved snapshots.

Trial enforcement is offline deterrence rather than unbreakable DRM. Signed and notarized distribution protects the embedded deadline from casual modification, and the app detects meaningful clock rollback, but a determined user with full control of the Mac can still bypass a fully local restriction.

Local artifacts are ad-hoc signed. A build shared with another Mac must use an Apple Developer ID certificate and Apple notarization:

```bash
export APPLE_SIGNING_IDENTITY="Developer ID Application: Your Company Name (TEAMID)"
export APPLE_NOTARIZE_KEYCHAIN_PROFILE="the-institute-notary"

xcrun notarytool store-credentials "the-institute-notary" \
  --apple-id "you@example.com" \
  --team-id "TEAMID" \
  --password "app-specific-password"
```

CI may use `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, and `APPLE_TEAM_ID` instead of a stored keychain profile. Verify a finished notarized build with:

```bash
spctl --assess --type execute --verbose "out/The Institute-darwin-arm64/The Institute.app"
xcrun stapler validate "out/The Institute-darwin-arm64/The Institute.app"
```

Packaged desktop builds use the managed secure backend by default. QA can opt into an external backend by setting `SECURE_BACKEND_API_BASE_URL` and `CANVA_BANANA_ALLOW_EXTERNAL_SECURE_BACKEND=1`. If that backend requires desktop authentication, use the same secret for `CANVA_BANANA_EXTERNAL_SECURE_BACKEND_AUTH_TOKEN` in the app and `CANVA_BANANA_DESKTOP_AUTH_TOKEN` in the backend.

## Reusable private library

The editor now lives in `packages/workspace`, and shared Node/Python provider services live in `packages/runtime`. The existing web and Electron apps consume the extracted implementation. See [workspace integration](packages/workspace/README.md) and [provider runtime setup](packages/runtime/README.md).

Build private artifacts with `npm run pack:workspace` and `npm run pack:runtime`; nothing is published. Run `npm run smoke:workspace` to install/typecheck/build the tarballs outside this monorepo, followed by `npm run test:consumer` for Playwright acceptance (install its browser once with `npx playwright install chromium`).

Storyboard's committed `feat/reforacle` branch informed the host API and compatibility fixtures. Replacing Storyboard's editor is a separate task; this repository change does not modify that application.

## License

We want everyone who uses Canva Banana to be able to study it, improve it, and share those improvements. Canva Banana is licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`).

You can use Canva Banana privately, sell copies, or run a paid service. If you distribute a modified version, you must license the covered work under the same terms. If you distribute binaries, you must also make the corresponding source available as described in section 6. If you modify Canva Banana and let people interact with it over a network, you must prominently offer those users the corresponding source for that version at no charge under section 13.

See [Contributing](CONTRIBUTING.md) to send changes upstream.
