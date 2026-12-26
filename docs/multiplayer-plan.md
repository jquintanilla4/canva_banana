# Multiplayer

A team of 6 to 15 creatives works in one project at the same time, in the canvas, the node view and the split view. Everyone sees the same items, nodes, wires, notes and drawings, and every result. A small server keeps the layout in sync. It never holds images, video or audio: those live on the team's own computers, which pass missing files to each other.

## Resume here

- **Branch.** `feat/multiplayer`, cut from `codex/canvas-agent` at `9e518e1`.
- **Status.** Planned on 26 December 2026. Yjs and Hocuspocus were [checked again](#why-yjs-and-hocuspocus) the same day with small local scripts. Nothing is built.
- **Next action.** Run the two tests, [T1](#t1-sync) and [T2](#t2-files). They are throwaway code. Nobody else is available to test over the holidays, so both start with [simulated teammates](#simulated-teammates). M0 to M2 can start once T1 passes, because they do not depend on how files travel. M6 waits for T2 on real networks.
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
| File transfer | WebRTC data channels, compared with [WebTorrent](https://github.com/webtorrent/webtorrent) in T2 | WebRTC is already in Electron. WebTorrent adds sharing pieces between several people. |
| Relay | None in the first version | T2 shows how often a direct connection fails. A relay can be added without changing the rest. |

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
| A new generated result | Each app downloads it from the provider's link |
| Imports, recordings, crops, and anything with an expired link | Directly between teammates |
| API keys, the assistant, prompt bar, zoom | Stay on each computer |

The sync server also introduces two computers to each other before a file transfer. Those messages are tiny.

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
- **An "out of date" mark must mean the same on every computer.** The run signature uses file name, size and revision, which are shared. For ChatGPT text it also uses the account id (`services/nodeGraph/runSignature.ts`), so a teammate's draft would always look out of date. That part needs a different rule in team projects.

## The shared document

Each item, node, wire, note, group and stroke is its own entry, found by id. Each field in an entry syncs separately, so Ana can move a picture while Ben marks it as a favourite.

| Problem today | Change |
| --- | --- |
| Item order is the array order | An order key per item, so two people can add or reorder at once |
| `Path` has no id | An id per stroke. A finished stroke never changes, so it is stored whole. |
| Note labels come from a local counter (`hooks/useNotesPanel.ts`) | Two people can create the same number. After a merge, one rule on every computer renumbers the later one. |
| Notes, prompts and text nodes are plain strings | Shared text, so two people typing in the same box both keep their words |
| Settings are plain values | If two people change the same setting, one value wins on every computer |
| `runs`, `positions` and `folded` are grouped by node id | Two people adding the first entry for the same node would lose one, including a paid result. Each run record is its own entry under its run id. Positions and folded state are single values, where losing one is harmless. |

**No two computers may create a shared entry with the same id.** Ids are always random. Containers are created once, by the computer that creates or converts the project, before anyone else joins. Turning a derived node into a stored one also needs care: two people doing it at once get two nodes for the same results, and one rule must merge them.

### Connecting it to the app

Edits already go through `useCanvasHistory`: `setState`, `replaceState`, `commit` and `updateImagesMetadata`. That stays the only way in.

1. A local edit compares the state before and after, and writes only the differences.
2. A teammate's edit updates the state without adding a step to your undo history.
3. While you drag, your unfinished edit stays on top of incoming changes. `utils/canvasImageDraftMerge.ts` and `utils/nodeGraphDraftMerge.ts` already do this for generated results that arrive during a drag.
4. The drag shows live to others as a temporary message, and is saved once, on release.

An incoming change must never cause a write back, or two computers could answer each other forever.

### Undo

- Undo and redo act only on your own edits, including those your assistant made for you.
- One action stays one step, and only the newest 30 are kept, as today. Yjs keeps every step unless we remove old ones.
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
3. Teammates who are online and have the file

Every file is checked against its fingerprint. A wrong or damaged file is thrown away and the next source is tried.

The item appears at once, at its right place and size. It shows one of: downloading with progress, waiting for a named person to come online, or not available. `CanvasImage` requires a loaded `element` and `file` today, so M3 adds this state. A generation, crop or export that needs a missing file is blocked with the reason.

### Between teammates

- **Pieces.** Files are split into pieces, each with its own check. A dropped transfer continues where it stopped.
- **Sharing the load.** Sending a 500 MB import to 14 people from one computer means uploading 7 GB. Anyone who has a piece passes it on.
- **Blocked connections.** If Ana cannot reach Ben, Ben gets the file from someone who can reach both. If nobody can, the app says so and keeps trying.
- **Limits.** Uploads have a speed limit setting and slow down while the app is uploading to a provider.
- **Disk.** Large files stream to disk, never fully into memory. No size limits are added.
- **Nearly lost files.** The app shows which files exist on only one computer, and warns before it closes.

Someone who has the file must be online with the app open. Saving everything on arrival makes this rare, but nothing can recover a file that no computer has. A team that wants more safety can leave one computer on with the project open.

### Local storage

Files are stored once per fingerprint in the app's own data folder, and shown in the existing storage panel. Leaving a project offers to delete them. Clearing files warns about any that exist nowhere else among the people online.

## Generating together

- Each person runs with their own keys. Without the key for a model, they can edit its node but not run it, and the app says why.
- A run is shown to everyone: who started it, progress, and a placeholder. The person who started it places the result, once, and one undo step removes it.
- **Claims.** Before a node runs, the app asks the server for a claim. The server gives it to one person, so two clicks at the same moment cannot both pay. The other person sees who is running it and can still choose to run.
- **Run all** claims each step as it starts, and skips or waits for steps a teammate is running. The review shows this before anything is paid.
- **Lost connection.** The claim stays for a short time, then shows "status unknown", because the provider may still be working. If the server cannot be reached, the app says it cannot check for teammates before a paid run.
- If the computer that started a run closes, only that computer can recover the result. Others see it as interrupted.

## Joining and safety

- The invite link holds the project id and a long random secret. The server stores only a hash of the secret.
- The person who creates the project holds an owner key, saved with the existing secret storage. It can reset the link and close the project. Losing it means losing those two powers, not the project.
- Resetting the link disconnects everyone. They need the new link. It cannot take back files or project data they already have.
- Anyone with the link can edit everything and get all media. The invite screen says so.
- Teammates' computers connect directly, so they can see each other's internet address. The invite screen says this too.
- API keys and assistant chats never enter the shared document. A test checks this.
- Links in the document are data from other people. The app fetches only `https` links, never an address on the local machine or network, and checks the fingerprint.
- Files from teammates go through the same checks as imported files, including SVG.
- Text written by a teammate can reach your assistant, and could try to give it orders. The assistant treats it as content, and paid and destructive actions keep their approval card.

## Project files and backups

- An existing project can be turned into a team project. The original file is left unchanged.
- A team project can be saved as a normal project file. If media is missing, the app lists it first and does not silently save holes.
- Every computer keeps a full copy of the shared document. If the server is lost, it can be rebuilt from an up-to-date copy.
- The server's database is backed up daily to a different provider. A restore is tested before release.
- Solo projects keep working with no server and no account.

## Every view

These rows go into the [parity table](node-view-plan.md#parity-with-the-canvas) as they are built.

| Feature | Canvas | Node view | Split view |
| --- | --- | --- | --- |
| Cursors and names | At canvas positions | At node positions | Shown on the side each person is using |
| Teammate's selection | Coloured outline | Coloured outline on the node | Both |
| Generating | Placeholder with name | Node shows name and progress | Both |
| Missing file | State on the item | State on the node's result | Both |
| People, invite, connection state | App bar | App bar | App bar |

## Assistant

The assistant is not shared, but it must work in a team project:

- Its edits use the same handlers, so they sync like any other edit.
- It can say who is online, who is running what, and which files are missing.
- `run_node` returns that a teammate is running the node, and does not start a second paid run without approval.
- Creating, joining and resetting invites are open to the assistant unless the owner decides otherwise. See [Open questions](#open-questions). Resetting is `destructive`.

## The server

- New package `apps/sync-server`: Hocuspocus, SQLite, claims, and messages that introduce computers for transfers.
- Claims live in memory. After a restart, computers with a run in progress claim it again before new claims are given out.
- It rejects oversized messages and limits rates per connection.
- It logs connection counts and errors, never project content.
- It holds each project's text, prompts and links in readable form. The privacy note says so.
- **exe.dev.** [$15 a month](https://exe.dev/pricing) with 200 GiB of bandwidth, which is enough because no media passes through it. All public traffic uses [one web port per server](https://exe.dev/docs/proxy), which suits live connections but probably not a relay.
- Nothing in the code depends on exe.dev. Moving means copying the database and changing the address, so the app uses a domain the owner controls.
- To find their own internet address, computers use a public STUN service. This is a small outside dependency, and the address is a setting.

### Saving on the server

Hocuspocus confirms an edit when it arrives, but by default saves the whole document 2 to 10 seconds later. Its own SQLite add-on is [described as being for local development](https://tiptap.dev/docs/hocuspocus/server/extensions/sqlite). So we write our own saving:

- Each edit is added to a log in SQLite as it arrives, and the log is folded into the full document from time to time.
- The app shows "saved" only when the server has written the edit to disk.
- Every app also keeps its own copy, and sends anything the server is missing when it next connects.
- A failed save raises an alert. It is never silent.

## Tests before building

Both live outside the app, in a temporary folder, with sample files. They make no paid requests.

### Simulated teammates

One person runs both tests for now.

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
| One window works offline for an hour, then reconnects | Merges with nothing lost |
| 15 connections with moving cursors, from two or three regions | A move shows within 200 ms for people in the server's region. Record the other regions. |
| The same with added delay, low speed and repeated cuts | Slower, but every window ends the same and nothing is lost |
| Connections stay open for 8 hours through exe.dev | Drops recover without help within 10 seconds |
| The server is killed during edits, and again just after the last person leaves | No edit shown as saved is lost |
| Two people add the first result to the same node at once | Both results stay |
| A week of edits, simulated | Record the document size, open time and memory. Compare with Loro if opening takes over 1 second. |

### T2: Files

**Part 1, simulated, now.** The real Electron version in several windows on one Mac, plus virtual networks with different router types. This covers every check below except how often real networks connect directly. Speeds are measured against the simulated limits.

**Part 2, real, when people are available.** At least three computers and two networks, on Mac and Windows. Include an office or hotel network, and any country where teams work. Mainland China needs its own test. A phone hotspot counts as a second network.

Compare plain WebRTC with WebTorrent, using files of 10 MB, 500 MB and 4 GB.

| Check | Pass |
| --- | --- |
| Direct connection between each pair of networks | Part 1: works or fails as expected for each router type, and says so clearly. Part 2: record how often it works. Below 90%, add a relay to the plan. |
| 500 MB to one person | At least 70% of the sender's upload speed |
| 500 MB to four people | The sender uploads less than twice the file size |
| Connection lost halfway | Continues without starting over |
| 4 GB file | Memory stays below 500 MB, and the app stays responsive |
| Damaged piece | Rejected and fetched again |
| Ana and Ben cannot connect, Carla can reach both | Ben gets the file through Carla's copy |

These limits are starting points. If a test fails, change the plan before building.

## Milestones

Each one ends with a working app, passing tests, and a try in all three views.

- [ ] **M0: Facts.** Record the baseline. For every model and provider, list whether there is a link, how long it lasts, and whether it works from another computer without the key.
- [ ] **M1: Prepare the solo app.** Separate shared and private state. Add stroke ids and order keys. Old project files still open, and new files still open in the current release.
- [ ] **M2: Shared document.** Connect Yjs behind `useCanvasHistory`, with undo for your own edits only. Two copies on one computer stay in sync in tests.
- [ ] **M3: Media.** Local store, fingerprints, kept links, and the downloading and missing states.
- [ ] **M4: Server and joining.** `apps/sync-server`, create, invite, join, reset, offline and reconnect.
- [ ] **M5: Working together.** Cursors, names, selections and live drags in all three views.
- [ ] **M6: File transfer.** Starts after T2 part 2. The design chosen by T2, the "only on this computer" warning, and speed limits.
- [ ] **M7: Generating together.** Claims, shared progress, Run all, and interrupted runs.
- [ ] **M8: Convert, export and assistant.** Team projects from existing files, saving a team project as a file, and the assistant's tools.
- [ ] **M9: Trial.** A real team uses it for a week. Restore the server from a backup. Fix what they find.

M1 can ship before the rest.

### Testing

- Random edits from several simulated people, delivered late and out of order, must end the same on every computer.
- An older app version in the same project must not remove anything it does not know.
- Desktop runs use separate `--user-data-dir` folders, sample files and empty provider keys, as AGENTS.md describes.
- Accessibility: people joining, leaving and finishing runs are announced without interrupting, and nobody is identified by colour alone.

## Not in the first version

Web app, accounts, view-only roles, comments and chat, version history, following a teammate's view, shared API keys, a relay, and hosted media.

If accounts, billing or team dashboards come later, a database such as Convex could handle those beside Yjs.

## Risks

| Risk | What we do |
| --- | --- |
| Direct connections fail too often | T2 measures it. Teammates pass files on, and a relay can be added. |
| Simulated tests look better than real use | T2 part 2 before M6, and a real team in M9 |
| A file exists on one computer that is offline or lost | Save on arrival, warn early, and suggest leaving one computer on |
| Undo changes break the solo app | M1 and M2 keep the current undo tests and add new ones before switching |
| Two people pay for the same run | The server gives out claims |
| The document grows with every edit | T1 measures a week of use. If needed, compact it while nobody is connected. |
| The server is down | People keep editing and generating alone, and merge later. New transfers between teammates wait. |
| Hocuspocus is maintained mainly by one company, Tiptap | It is MIT licensed, and projects are stored in the Yjs format, so another Yjs server can take over |
| exe.dev closes long connections or changes its terms | T1 checks connections. The server runs on any host. |

## Open questions

1. **Where are most teams?** This decides the server's region, and whether mainland China needs its own setup.
2. **Should solo projects also use the new undo?** Proposed: yes, after M2 is proven, so there is only one version of undo to maintain.
3. **May the assistant create, join and reset invites?** AGENTS.md asks for everything to work through it, but an invite gives access to the whole project. Proposed: yes, with an approval card.
4. **Should fal links be kept longer than the default?** Longer links mean fewer transfers between teammates, but the files stay public to anyone with the link. fal's storage cost has not been checked.
5. **How long does the server keep a project nobody opens?** Proposed: until the owner of the project closes it.
