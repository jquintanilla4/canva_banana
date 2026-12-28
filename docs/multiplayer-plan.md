# Multiplayer

A team of 6 to 15 creatives works in one project at the same time, in the canvas, the node view and the split view. Everyone sees the same items, nodes, wires, notes and drawings, and every result. A small server keeps the layout in sync. It never holds images, video or audio: those live on the team's own computers, which pass missing files to each other.

## Resume here

- **Branch.** `feat/multiplayer`, cut from `codex/canvas-agent` at `9e518e1`.
- **Status.** Planned on 26 December 2026. Yjs and Hocuspocus were [checked again](#why-yjs-and-hocuspocus) the same day with small local scripts. Nothing is built.
- **Next action.** Start [T1](#t1-sync), [T1b](#t1b-app-edits) and [T2](#t2-files) with [simulated teammates](#simulated-teammates). M0 can start now. Use T1b to guide M1 and require T1 and T1b to pass before completing M2. M6 waits for T2 on real networks.
- **First multiplayer release.** Build and test the full desktop workflow together, including multi-source transfers from the start. The milestones are development steps. Release after M9, once the team trial and recovery checks pass.
- **Baseline.** Not measured yet. M0 records test, lint and type check results before any change.
- **House rules.** Follow [AGENTS.md](../AGENTS.md): no code comments, stable translation keys in every locale, all three views, and no paid generation without the owner's approval.
- **Paths.** Unless a path starts with `apps/`, `packages/` or `docs/`, it is relative to `packages/workspace/src/`.

## Decisions

### Made by the owner

These are not reopened.

| Topic | Decision |
| --- | --- |
| Media | No media in the cloud. The app makes large files and hosting them would get expensive. |
| Missing files | When a link has expired, the file comes directly from a teammate's computer. |
| Local copies | Every open app saves all new media to its own disk right away. |
| File sharing | Plan for full multi-source transfers in the first version without a separate VPN membership or per-person networking subscription. |
| Hosting | The owner runs one sync server for everyone. exe.dev is preferred because it is agent friendly. |
| Team size | 6 to 15 people in a project at once. |
| Joining | An invite link and a name. Everyone with the link can edit. |
| Platforms | Desktop first, on Mac and Windows. |
| Paying | Each person uses their own API keys. |
| Assistant | Not shared. Each person has their own, on their own computer. |
| Offline | Keep working, and merge on reconnect. |
| Live runs | Teammates see who is generating and the progress. Running a node that is already running asks first. |

### Proposed

The tests confirm or change these.

| Topic | Proposal | Reason |
| --- | --- | --- |
| Shared document | [Yjs](https://github.com/yjs/docs) | It merges offline edits and can [undo only your own changes](https://github.com/yjs/docs/blob/main/api/undo-manager.md). Convex and SpacetimeDB would leave both for us to build. |
| Sync server | [Hocuspocus](https://github.com/ueberdosis/hocuspocus), one document per project, with [our own saving](#saving-on-the-server) to SQLite | Open source under MIT, made for Yjs, and runs on any host with Node 22 or newer. |
| File transfer | Prefer [WebTorrent](https://webtorrent.io/docs) in Electron. Its [browser build uses WebRTC](https://webtorrent.io/faq). | It coordinates sharing pieces between several people. T2 compares it with implementing that coordination ourselves over WebRTC data channels. |
| Blocked connections | Try another teammate first. Test [TURN](https://webrtc.org/getting-started/turn-server) separately in T2 | A relay forwards encrypted traffic and consumes bandwidth. Decide whether to allow that before M6, using real transfer results and cost. The sync server never carries media. |

### Why Yjs and Hocuspocus

Checked on 26 December 2026 with Yjs 13.6.33, Hocuspocus 4.11.0 and Loro 1.21.3, on one computer. T1 still has to prove them over a real network and inside the app.

| Check | Result |
| --- | --- |
| Ana moves an item, Ben marks it as a favourite, Ana undoes | Only the move is undone |
| Ana and Ben set the same field, Ana undoes | Ben's newer value stays. This needs `ignoreRemoteMapChanges` left off, its default. |
| Ana deletes an item while Ben edits it offline, then Ana undoes | The item returns without Ben's offline edit. Loro does the same. |
| Two people create an entry with the same id at once | **One whole entry is lost** |
| Undo steps kept after 100 edits | 100. There is no limit unless we add one. |
| 1,000 items moved 50,000 times | The document grows from 0.4 MB to 1.3 MB and opens in 34 ms |
| 15 people moving cursors 15 times a second | 5 ms typical and 15 ms at worst for 99% of moves, with no network between them |
| Two people claim one node | The server gives it to the first |
| The server is killed while people are connected | They reconnect and restore every edit |
| The server is killed just after the last person leaves | **Edits it had confirmed but not saved are missing from the server** |

| Alternative | Why not |
| --- | --- |
| [Loro](https://www.loro.dev) | The closest rival. Undo behaved the same, and it was faster and smaller in the growth check. It has no ready server like Hocuspocus, and it is newer. It is the fallback if T1 shows Yjs is too slow or grows too much. |
| Automerge | Keeps the full history, which we do not need. Not measured. |
| tldraw sync | Made for canvases, but [production use needs a tldraw licence](https://tldraw.dev/faq), and it expects tldraw's own data. |
| Our own protocol, [as Figma did](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/) | A simpler idea on paper, with the newest value winning per field. We would have to write and prove sync, offline and undo ourselves. Yjs already gives the same result per field. |

Use Yjs 13. Version 14 is still a beta. The document format belongs to Yjs, not Hocuspocus, so the server can be replaced without converting projects.

## How it works

| What | Where it goes |
| --- | --- |
| Positions, nodes, wires, notes, drawings, links, file fingerprints | The shared document, through the sync server, and a copy on every computer |
| Cursors, names, selections, items being dragged, run progress | Live messages through the sync server, never saved |
| A new generated result | The creator saves it locally. Teammates try a usable provider link, then fetch missing pieces from each other. |
| Imports, recordings, crops, and anything without a usable link | Teammates share verified pieces as soon as they have them |
| API keys, the assistant, prompt bar, zoom | Stay on each computer |

The sync server introduces teammates through a private tracker. The tracker tells each app which computers can exchange pieces of a file. It handles connection messages only.

## Shared and private

Today `AppState` (`hooks/useCanvasHistory.ts`) mixes the two. M1 separates them.

| Shared | Private |
| --- | --- |
| Items: position, size, rotation, order, favourite, file name, generation details, transcript | `isPlaying` and `currentPlaybackTime`, stored on `CanvasImage` today |
| Nodes, recipes, wires, positions, groups, titles, folded state, run records | Selection, zoom, view mode, active tool |
| Notes and their pins | The prompt bar text, model and settings |
| Drawings and Flux regions | API keys, ChatGPT account, Jimeng session |
| Who is running what | The folder chosen in an Auto download node |
| | Assistant chat, blind test mode, the queue panel, notification settings |

Two rules follow:

- **An Auto download node saves only for people who chose a folder on their own computer.** Otherwise one node would write files to everyone's disk.
- **An "out of date" mark must mean the same on every computer.** Keep the distinction in `services/nodeGraph/runSignature.ts`. Text drafts already use `signTextInputs` and the model id. The local execution check in `signPlan` can include the ChatGPT account id. Keep account details private. Use shared file descriptors and revisions for comparisons even while bytes are missing. Show availability separately.

## The shared document

Each item, node, wire, note, group and stroke is its own entry, found by id. Each field in an entry syncs separately, so Ana can move a picture while Ben marks it as a favourite.

| Problem today | Change |
| --- | --- |
| Item order is the array order | An order key per item, so two people can add or reorder at once |
| `Path` has no id | An id per stroke. A finished stroke never changes, so it is stored whole. |
| Note labels come from a local counter (`hooks/useNotesPanel.ts`) | Two people can create the same number. After a merge, one rule on every computer renumbers the later one. |
| Notes, node prompts and text nodes are plain strings | Shared text, so two people typing in the same box both keep their words. The canvas prompt bar stays private. |
| AI text drafts and their details are parallel arrays with a selected index | Give each draft its own id, text and details. Select by id so concurrent results stay paired with their inputs. |
| Settings are plain values | If two people change the same setting, one value wins on every computer |
| `runs`, `positions` and `folded` are grouped by node id | Two people adding the first entry for the same node would lose one, including a paid result. Each run record is its own entry under its run id. Positions and folded state are single values, where losing one is harmless. |

**No two computers may create a shared entry with the same id.** Give new entries random ids. The computer that creates or converts the project creates shared containers once, before anyone else joins.

### Concurrent graph edits

Two changes can each pass `services/nodeGraph/connections.ts` and together make a graph that cannot run. For example, Ana wires A to B while Ben wires B to A offline. Every computer must derive the same runnable graph from the merged entries.

1. When two people turn the same derived node into a stored node, match them by their original result identity. Use the lowest stable id as the common target, redirect references and retain both sets of results and edits. Flag incompatible choices.
2. Resolve model and port settings first. Consider wires in a stable order, breaking equal order keys by wire id. Use the same ordering for reference inputs. Arrival order and local clocks must never decide what goes to a provider.
3. Reuse the app's rules for cycles, duplicate inputs, incompatible types, single-input ports and reference limits. Keep conflicting wires visible but inactive, with the reason. Recompute from the shared entries without writing automatic repairs back into the document.
4. Block affected runs until the conflict is resolved. The node menu and assistant use the same action to keep, reconnect or remove a wire. Each resolution is one undo step. Run all must explain which dependent steps it skipped.

### Connecting it to the app

Edits already go through `useCanvasHistory`: `setState`, `replaceState`, `commit` and `updateImagesMetadata`. That stays the only way in.

1. A local edit compares the state before and after, and writes only the differences.
2. A teammate's edit updates the state without adding a step to your undo history.
3. While you drag, your unfinished edit stays on top of incoming changes. `utils/canvasImageDraftMerge.ts` and `utils/nodeGraphDraftMerge.ts` already do this for generated results that arrive during a drag.
4. The drag shows live to others as a temporary message, and is saved once, on release.
5. For drawings and notes, keep the ids and values present when editing began. Apply only local additions, edits and explicit deletions to the latest state. A stale array must never replace a teammate's new stroke or note. The current path signature compares point count and tool, so two different strokes can look identical to history. Fix this in M1.

An incoming change must never cause a write back, or two computers could answer each other forever.

### Undo

- Undo and redo act only on your own edits, including those your assistant made for you.
- One action stays one step, and only the newest 30 are kept. Use local transaction origins and [explicit undo boundaries](https://docs.yjs.dev/api/undo-manager) so two quick actions stay separate and a multi-item action undoes together. Exclude incoming edits, presence and background metadata updates.
- If a teammate changed the same field after you, your undo leaves their value alone.
- If you undo adding an item, it goes away for everyone, even if a teammate has edited it since. The app names what was removed.
- The app restores one of 30 saved states today. In a team, that would also erase what others did since.
- The prompt bar is private, but undo restores its text today. That text stays in a private record attached to each step.
- `updateImagesMetadata` changes every saved state, so it is not undoable. It stays that way.
- If a teammate deleted something you changed, undoing your change does not bring it back.

### Deleting

- Deleting an item shows as deleted for everyone. The person who deleted it can undo. Edits a teammate made to it while offline do not come back.
- If someone deletes an item while a teammate edits it, the delete wins.
- Wires to a deleted node are cleaned up by the same rule on every computer.
- Files stay in the local store until the person clears them, so an undo always finds its file.

### Different app versions

`services/nodeGraph/guards.ts` drops a node kind it does not know. In a team, an older app could then delete a teammate's newer node for everyone. So:

- An older app shows an unknown entry as unsupported, and never edits or removes it.
- The document has a format version. An app that is too old opens it read-only and asks for an update.
- Incoming data goes through the same checks as an opened file. Damaged entries are hidden, not deleted.

## Media

### What a shared item carries

- A fingerprint of the file (SHA-256), its size, type and name
- A reference to one project-specific transfer manifest for that file. It identifies the torrent, piece size and piece checks. Keep the manifest separate from the item so duplicates can share it and large lists of checks can be streamed separately.
- The provider's link and when it expires, if there is one
- Who added it

The app already keeps some video links in `metadata.generation.url`. It drops links for images, which `services/fal/responses.ts` turns into raw data on arrival.

### How long links last

| Source | Link |
| --- | --- |
| fal | [At least 7 days](https://fal.ai/docs/documentation/model-apis/faq.md) by default. It can be [set per request](https://fal.ai/docs/documentation/model-apis/media-expiration.md), up to no expiry. Public to anyone who has it. |
| fal with `sync_mode` on | Returned as raw data, so there is no link |
| BytePlus | [24 hours, and at most 100 downloads](https://docs.byteplus.com/docs/en/modelark/video-generation-tutorial.md) |
| Volcengine | [24 hours](https://docs.volcengine.com/docs/6492/2165104?lang=en) |
| Direct Gemini | None. The app receives raw data. |
| TokenHub, Qianwen, Jimeng | Not checked. M0 finds out. |
| Imports, recordings, crops, trims, frames, stems | None |

M0 also checks that each kept link works from another computer without the creator's key. The app fetches fal files through a local proxy, and some links could point to the creator's own machine.

### Getting a file

The app tries these in order:

1. Its own disk, by fingerprint
2. The provider's link, if it has not expired
3. Online teammates who together have the missing pieces

Check the complete file against its SHA-256 fingerprint before making it available to the app. If a provider link fails, stalls or returns the wrong bytes, automatically switch to teammates. Preserve verified pieces. Each computer that gets a valid copy, including via a provider, can share it using the project's original manifest.

The item appears at once, at its right place and size. It shows one of: downloading with progress, waiting for a named person to come online, or not available. `CanvasImage` requires a loaded `element` and `file` today, so M3 adds this state. A generation, crop or export that needs a missing file is blocked with the reason.

### Between teammates

Use one desktop transfer service for the canvas, nodes and assistant. The service owns the file queue, progress, retries and which pieces are available. Keep WebTorrent details out of project exports and the UI. The first implementation includes all of the following.

- **Sharing the load.** Sending a 500 MB import to 14 people from one computer would cost it 7 GB of uploads. Download from several teammates at once. Anyone with a verified piece can pass it on before the whole file arrives.
- **Recovery.** Save completed pieces and progress to disk. Recheck partial files after a restart, retry damaged pieces from another source and resume after sleep, network changes or a teammate leaving.
- **Blocked connections.** If Ana cannot reach Ben, Carla can fetch pieces from Ana and pass them to Ben. If no permitted route exists, show who last had a copy, explain the wait and retry automatically when someone reconnects.
- **Limits.** Bound simultaneous transfers, prioritise files needed for an active edit and respect the local upload speed setting. Slow down while uploading to a provider.
- **Disk.** Use a disk-backed [WebTorrent piece store](https://webtorrent.io/docs) with bounded memory. Stream large files through hashing, sending, receiving and verification. On a full disk, pause with a clear warning and resume after space is available. No file size limit is added.

### Copies and availability

Track complete, verified copies per project and device. An open app reports when it has verified or cleared a file. Count a device once even if it has several windows. A partial download, a working provider link and a server backup do not count as complete local copies.

| What the app shows | Evidence |
| --- | --- |
| Saved locally | This computer has verified the complete file on disk |
| Replicated | At least two distinct computers have confirmed complete copies |
| At risk | Only one computer has a known complete copy. Warn before it closes the project or clears the file. |
| No known complete copy | Try the provider and any remaining pieces. Show what is missing if the transfer cannot finish. |

Show the last confirmation time and which copies are reachable now. Going offline leaves a last-known copy, with availability unconfirmed. Refresh that information on reconnect. A file can be replicated and still be temporarily unavailable.

### Optional studio computer

A team can leave the project open in the ordinary desktop app on a Mac or PC that stays awake and online. It joins with the same invite, saves files and shares them like any teammate. If Ana imports a video and closes her laptop after the studio computer has received it, Ben can still get it the next morning.

Any teammate's computer can do this. The app works without a dedicated machine. The computer has full project access and needs enough disk space. It cannot recover a file it never received, and the team still needs independent backups.

### Local storage

Files are stored once per fingerprint in the app's own data folder, and shown in the existing storage panel. Leaving a project stops sharing immediately and offers to clear local copies. Keep files still referenced by other projects. Warn before removing the last known copy or when other copies cannot be confirmed.

## Generating together

- Each person runs with their own keys. Without the key for a model, they can edit its node but not run it, and the app says why.
- A run is shown to everyone: who started it, progress, and a placeholder. The person who started it places the result, once, and one undo step removes it.
- **Claims.** Before dispatch, the server checks and records a claim for the project and node in one SQLite transaction. It replies only after commit. Store the run id, participant id, shared input fingerprint, status and timestamps. Repeating a claim with the same run id returns the existing decision. Keep provider credentials and recovery details on the initiating device.
- **One path to payment.** Run, retry, Run all and the assistant use the same checks. Recheck the approved request, including input revisions, settings, local account and any duplicate-run override, after acquiring the claim. If anything changed, stop before submission and review again. A reconnect alone must never resubmit a paid job.
- **Run all** shows known conflicts in the review and checks again at each step. Wait or skip if someone else started it. Recheck dependencies before continuing and explain skipped steps.
- **Interrupted runs.** After a restart or missed heartbeat, keep an unresolved claim as status unknown until the initiating device reconciles it with the provider. Only that device can recover the result. Record completion once by run id. If recovery is impossible, show the uncertainty.
- **Possible duplicate charges.** When a run is active, its outcome is unknown or the server is unreachable, a second paid run requires explicit approval of that risk. Run all skips such a step unless separately approved. Record offline attempts locally and reconcile on reconnect. A claim cannot guarantee what a provider charged after a lost response.

## Joining and safety

- The invite link holds the project id and a long random secret. The server stores only a hash of the secret.
- The person who creates the project holds an owner key, saved with the existing secret storage. It can reset the link and close the project. Losing it means losing those two powers, not the project.
- Resetting the link invalidates sync and tracker sessions. Close active peer connections on revocation and expire transfer permissions after a short interval if the server is unreachable. Require the new invite to reconnect. Resetting cannot take back files or project data people already have.
- Anyone with the link can edit everything and get all media. The invite screen says so.
- Teammates' computers connect directly, so they can see each other's internet address. The invite screen says this too.
- API keys and assistant chats never enter the shared document. A test checks this.
- Links in the document are data from other people. The app fetches only `https` links, never an address on the local machine or network, and checks the fingerprint.
- Files from teammates go through the same checks as imported files, including SVG.
- **Private transfers.** Authenticate tracker requests and authorise peers against the current project, invite version and file before sharing pieces. Scope each swarm (the computers exchanging one file) to one project. A fingerprint or torrent id alone never gives access, even when the same bytes exist in two projects.
- Use only our private WebSocket tracker. Disable public trackers, distributed discovery (DHT), peer exchange, local discovery and web seeds. Accept only app-created, validated single-file manifests. Ignore external paths and discovery addresses. Verify the actual network traffic in T2. The [WebTorrent private flag](https://webtorrent.io/docs) alone cannot enforce project membership.
- Text written by a teammate can reach your assistant, and could try to give it orders. The assistant treats it as content, and paid and destructive actions keep their approval card.

## Project files and backups

- An existing project can be turned into a team project. The original file is left unchanged.
- A team project can be saved as a normal project file. If media is missing, the app lists it first and does not silently save holes.
- Every computer keeps a full copy of the shared document. If the server is lost, it can be rebuilt from an up-to-date copy.
- The server's database is backed up daily to a different provider. It contains project data and run records, with no media bytes. Test a restore with a stale backup, revalidate invite access and reconcile outstanding runs before allowing paid retries. Separately test recovering media from a second computer with provider links expired.
- Solo projects keep working with no server and no account.

## Every view

These rows go into the [parity table](node-view-plan.md#parity-with-the-canvas) as they are built.

| Feature | Canvas | Node view | Split view |
| --- | --- | --- | --- |
| Cursors and names | At canvas positions | At node positions | Shown on the side each person is using |
| Teammate's selection | Coloured outline | Coloured outline on the node | Both |
| Generating | Placeholder with name | Node shows name and progress | Both |
| Missing file | State on the item | State on the node's result | Both |
| Transfers and copies | Progress on items and copy status in storage | Progress on results and the same storage panel | One shared queue |
| Conflicting wires | Explain blocked results and offer to open the node | Mark inactive wires and offer resolution | Same explanation and actions |
| People, invite, connection state | App bar | App bar | App bar |

## Assistant

The assistant is not shared, but it must work in a team project:

- Its edits use the same handlers, so they sync like any other edit.
- It can say who is online, who is running what, which files are missing or at risk and which copies are reachable. It can retry transfers, set the local upload limit and resolve conflicting wires through the same handlers as the UI.
- `run_node` returns the reason a run is blocked, including conflicting wires, missing inputs and uncertain claims. A possible duplicate charge requires a new approval that names the risk.
- Creating, joining and resetting invites are open to the assistant unless the owner decides otherwise. See [Open questions](#open-questions). Resetting is `destructive`.

## The server

- The new `apps/sync-server` package uses SQLite internally and serves Hocuspocus and a private tracker on separate paths behind one HTTPS endpoint. T2 must prove that authenticated WebTorrent signalling works through this setup.
- SQLite keeps the document log, access records, last known verified copies and [run claims](#generating-together). Reload outstanding claims before accepting new runs. Cursor positions, live progress, connections and current reachability expire with the session.
- It rejects oversized messages and limits rates per connection.
- It logs connection counts and errors, never project content.
- It holds each project's text, prompts and links in readable form. The privacy note says so.
- **exe.dev.** The proposed [$15 a month plan](https://exe.dev/pricing) includes 200 GiB of bandwidth. Measure sync and tracker traffic through [the web proxy](https://exe.dev/docs/proxy) with 15 participants. Budget any TURN traffic separately.
- Nothing in the code depends on exe.dev. Moving means copying the database and changing the address, so the app uses a domain the owner controls.
- To find their own internet address, computers use a public STUN service. This is a small outside dependency, and the address is a setting.

### Saving on the server

Hocuspocus confirms an edit when it arrives, but by default saves the whole document 2 to 10 seconds later. Its own SQLite add-on is [described as being for local development](https://tiptap.dev/docs/hocuspocus/server/extensions/sqlite). So we write our own saving:

- Each edit is added to a log in SQLite as it arrives, and the log is folded into the full document from time to time.
- The app shows "saved" only when the server has written the edit to disk.
- Every app also keeps its own copy, and sends anything the server is missing when it next connects.
- A failed save raises an alert. It is never silent.

## Tests before building

Use disposable test harnesses in a temporary folder, sample files and simulated provider responses. T1b imports the real workspace code from a temporary copy. Keep the regression cases in the relevant suites as each milestone lands. No paid requests.

### Simulated teammates

One person can run the simulated checks.

| Real situation | How it is simulated | What it cannot show |
| --- | --- | --- |
| Teammates in other cities | Scripts on small exe.dev servers in other regions, connecting to the sync server over the real internet | Home and office internet, which is slower and less steady than a data centre |
| Slow or spotty internet | A small proxy on the Mac that adds delay, limits speed and cuts connections | Every way a real network misbehaves |
| Several people on one project | Separate app windows and scripts, each with its own data folder and identity | How it feels to work together |
| Home and office routers that block direct connections | Virtual networks on one Linux machine, including the strict router types | How common each type is among real teams |

Simulation can show that the design is wrong. It cannot show how often direct connections work for real teams, so that number stays open until real people test.

### T1: Sync

**Setup.** A Hocuspocus server on exe.dev, and small windows showing a document with 1,000 items, 300 nodes and 2,000 strokes.

| Check | Pass |
| --- | --- |
| Two people move different fields of the same item | Both changes stay |
| Ana undoes after Ben edits | Only Ana's change is undone |
| Ana deletes and undoes while Ben edits | Every window ends the same |
| One window works offline for an hour, restarts offline, then reconnects | Local edits survive restart. Independent edits merge and conflicts follow the documented rules. |
| 15 connections with moving cursors, from two or three regions | A move shows within 200 ms for people in the server's region. Record the other regions. |
| The same with added delay, low speed and repeated cuts | Every window ends the same, with the expected results for edits, deletes and undo |
| Connections stay open for 8 hours through exe.dev | Drops recover without help within 10 seconds |
| The server is killed during edits, and again just after the last person leaves | No edit shown as saved is lost |
| Two people add the first result to the same node at once | Both results stay |
| Two people claim one node, the server restarts after granting it, or the simulated provider loses its reply | Only one submission without an explicit override. Unknown status survives restart. Test retry, Run all and assistant entry points again in M7. |
| A week of edits, simulated | Record the document size, open time and memory. Compare with Loro if opening takes over 1 second. |

### T1b: App edits

Run the same edits in different delivery orders, with repeats and offline periods. Compare the displayed project, active wires, ordered inputs and the exact requests prepared for simulated providers on every computer.

Local checks against the solo app already reproduced three cases. Reversing two equally ordered wires changed which input won. Both halves of a cycle stayed active. Committing a drawing while another arrived kept only one stroke. Capture those failures first, then run the checks below through the shared document.

| Check | Pass |
| --- | --- |
| Ana and Ben add opposite wires, compete for a single port or exceed a reference limit | Same usable graph and visible conflicts everywhere. Affected runs stay blocked until resolved. |
| A model changes while someone wires an input or approves a run | Invalid inputs are flagged. A changed request never goes out under the old approval. |
| Both people store the same derived node or add text drafts concurrently | One logical node, both results and their correct metadata. Selection is stable. |
| A stroke arrives during a drawing, with equal and unequal point counts. A note arrives during typing or dragging. | Both independent changes survive. Undo removes only the local edit. |
| Two quick actions, one multi-item edit and 31 further actions | Separate quick actions, one step for the group, newest 30 retained |
| Different ChatGPT accounts open the same draft, one device still downloading inputs | Same staleness on both. Missing files block execution. Changing accounts invalidates local approval. |

### T2: Files

**Part 1, simulated, now.** The real Electron version in several windows on one Mac, plus virtual networks with different router types. This covers every check below except how often real networks connect directly. Speeds are measured against the simulated limits.

**Part 2, real, when people are available.** At least three computers and two networks, on Mac and Windows. Use five distinct peers for the four-recipient test. Include an office or hotel network, and any country where teams work. Mainland China needs its own test. A phone hotspot counts as a second network.

Start with the private WebTorrent setup, then use plain WebRTC data channels as a baseline on the same machines, networks and 10 MB, 500 MB and 4 GB files. Compare direct transfers, forwarding via teammates and a controlled TURN test with sample data. Measure connection success separately from successful delivery. Record route, time to first piece, completion time, bytes uploaded by each participant, relay traffic and estimated monthly cost.

| Check | Pass |
| --- | --- |
| Every pair of networks, including blocked direct connections | All controlled transfers finish with the right SHA-256 when every piece has a reachable, authorised source. With no route, explain the wait and resume when one appears. |
| Healthy network with an available source | First visible transfer progress within 3 seconds |
| 500 MB to one person on a direct connection | At least 70% of the sender's upload speed with sufficient receiving bandwidth |
| 500 MB to four people | All four finish. The original sender uploads less than twice the file size. Recipients share verified pieces before completing. |
| Connection lost halfway, app restarted, laptop sleeps or a source leaves | Resume from verified pieces, using other peers when available. Repeat with the original sender offline and the pieces split between teammates. |
| 4 GB file | Memory stays below 500 MB, and the app stays responsive |
| Damaged piece | Rejected and fetched again |
| Ana and Ben cannot connect, Carla can reach both | Ben gets the file through Carla's copy |
| Two projects contain the same file, an invite is reset mid-transfer, or an outsider knows the torrent id | No cross-project access or public announcements. Revocation closes connections within the permission lifetime. |
| Disk fills, a copy is cleared or a computer goes offline | Safe pause and resume, accurate warnings, no false claim of a complete or currently reachable copy |
| Provider link expires overnight, original uploader leaves | A late joiner recovers from any remaining verified copy, including an ordinary desktop left open in the studio |
| 15 peers join a project with many files while someone generates | Bound connections and memory, respect the upload limit and keep editing responsive. Record tracker load. |

**Decision before M6.** Prefer WebTorrent if it passes privacy, reliability, memory and sharing checks. If it fails, identify the cause and retest fixes. Use a custom WebRTC implementation only if it passes the same full set of checks. Decide whether encrypted relay traffic is acceptable based on how often real networks strand teammates. Record unresolved failures and revisit the design if any first-release requirement is infeasible.

## Milestones

Each milestone ends with a working app, passing tests and a try in all three views, including each active side in split view. Add assistant support, approval checks, localisation and the parity table row alongside each feature.

- [ ] **M0: Facts.** Record the baseline. For every model and provider, list whether there is a link, how long it lasts, and whether it works from another computer without the key.
- [ ] **M1: Prepare the solo app.** Separate shared and private state. Add stable ids, order keys and merging for drawings and notes. Old project files still open, and new solo files still open in the current release.
- [ ] **M2: Shared document.** Connect Yjs behind `useCanvasHistory`. Add local undo boundaries, offline persistence, deterministic graph conflict handling and resolution. Pass T1 and T1b.
- [ ] **M3: Media.** Disk-backed local store, fingerprints, transfer manifests, provider links, copy status and missing files.
- [ ] **M4: Server and joining.** `apps/sync-server`, durable saves, create, invite, join, revoke, offline and reconnect. Include assistant access under the agreed invite policy.
- [ ] **M5: Working together.** Cursors, names, selections and live drags in all three views.
- [ ] **M6: File transfer.** After T2 part 2, integrate private peer discovery, simultaneous multi-source sharing, verified resume, speed limits, blocked-network handling, replication tracking and warnings. Repeat T2 inside the app.
- [ ] **M7: Generating together.** Durable claims, duplicate approvals, retries, shared progress, Run all and recovery after interruption. Test with simulated providers.
- [ ] **M8: Convert and export.** Convert existing projects, save standalone files and check the complete workflow through the assistant and all three views.
- [ ] **M9: Trial and release checks.** A real team uses the full feature set for a week without requiring a dedicated studio machine. Restore the server and recover media independently. Fix issues and repeat failed checks before release.

### Testing

- Random edits from several simulated people, delivered late and out of order, must end the same on every computer.
- An older app version in the same project must not remove anything it does not know.
- Desktop runs use separate `--user-data-dir` folders, sample files and empty provider keys, as AGENTS.md describes.
- Accessibility: people joining, leaving and finishing runs are announced without interrupting, and nobody is identified by colour alone.

## Not in the first version

Web app, accounts, view-only roles, comments and chat, version history, following a teammate's view, shared API keys, dedicated studio server software and hosted media.

If accounts, billing or team dashboards come later, a database such as Convex could handle those beside Yjs.

## Risks

| Risk | What we do |
| --- | --- |
| Direct connections fail too often | T2 measures actual delivery through teammates and evaluates TURN costs and privacy before M6 |
| Simulated tests look better than real use | T2 part 2 before M6, and a real team in M9 |
| A file exists on one computer that is offline or lost | Track verified copies, warn early and let any teammate keep a desktop open |
| Concurrent wires change what a model receives | Resolve the graph consistently, surface conflicts and recheck approvals at dispatch |
| Undo changes break the solo app | M1 and M2 keep the current undo tests and add new ones before switching |
| Two people pay for the same run | Persist claims across restarts, reconcile uncertain outcomes and require explicit approval of duplicate risk |
| The document grows with every edit | T1 measures a week of use. If needed, compact it while nobody is connected. |
| The server is down | Save edits locally, warn before uncoordinated paid runs and merge later. New peer connections wait. Existing transfers pause when permissions expire. |
| Hocuspocus is maintained mainly by one company, Tiptap | It is MIT licensed, and projects are stored in the Yjs format, so another Yjs server can take over |
| exe.dev closes long connections or changes its terms | T1 checks connections. The server runs on any host. |

## Open questions

1. **Where are most teams?** This decides the server's region, and whether mainland China needs its own setup.
2. **Should solo projects also use the new undo?** Proposed: yes, after M2 is proven, so there is only one version of undo to maintain.
3. **May the assistant create, join and reset invites?** AGENTS.md asks for everything to work through it, but an invite gives access to the whole project. Proposed: yes, with an approval card.
4. **Should fal links be kept longer than the default?** Longer links mean fewer transfers between teammates, but the files stay public to anyone with the link. fal's storage cost has not been checked.
5. **How long does the server keep a project nobody opens?** Proposed: until the owner of the project closes it.
6. **May encrypted media pass through a relay when no teammate can bridge the connection?** Hosting media stays excluded. Use T2 to decide on transient forwarding, who pays for bandwidth and what monthly limit applies. Leave production relaying off pending that decision.
