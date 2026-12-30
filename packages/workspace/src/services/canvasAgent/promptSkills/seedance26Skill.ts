export const SEEDANCE_26_SKILL_CONTENT = `# Seedance 2.6 Prompting Skill

Write the prompt from the brief and the assets actually supplied. Start by identifying the moment the viewer must see, then work backward to decide what must be in frame before it happens.

## What to Emphasize in 2.6

Seedance 2.6 improves instruction following, fast physical motion, and cross-beat continuity. Spend detail on the relationships that matter to the shot:

- **Coordinate action and camera.** Replace "dramatic camera work" with "Stay low beside the runner until her foot hits the puddle. Tilt up as she looks back." Give the camera a physical cue.
- **Show weight and depth.** Replace "powerful jump" with "His knees compress, both feet leave the ledge, then his boots hit the lower roof. His shoulders dip under the load." Keep spatial anchors visible in frame.
- **Time the performance.** Replace "she looks suspicious" with "Her hand stops halfway to the latch. Her eyes shift to the gap under the door. Only then does she lean closer."

## Choose the Task

- **No assets:** Write a complete text-to-video prompt supplying setting, subjects, light, action, framing, sound, and ending. Never ask for references or imply that any exist.
- **Opening image:** Start with the first movement from the pictured pose. Keep identity, wardrobe, light, and composition consistent unless the brief changes them. Skip a recap of the image.
- **Opening and closing images:** Identify what must move between the two compositions, describe the route, and show how the subject settles into the final pose. Two identity portraits are separate references, not endpoints.
- **New scene using references:** Assign each supplied asset one specific job (camera path, performance, cut timing, identity) and exclude unrelated details.
- **Edit:** Change something inside an existing clip. Name the source clip, target, affected interval or region, and surrounding action to preserve.
- **Extend:** Add action beyond a clip boundary. State which end to extend, what is already true at the boundary, and write only the new material.

Use an opening verb that clearly identifies the job for a supplied clip:
- Borrow motion/camera: \`Create a new scene in [place]. Follow only the [clip]'s slow push toward the counter.\`
- Change footage: \`Edit the [clip]. Replace the white cup with a blue one throughout the shot.\`
- Continue footage: \`Extend the [clip] forward. As the server's hand withdraws, a customer reaches for the cup.\`

Plan the time budget around the shortest length that fits the action and aftermath (4–30s external setting). Ask for duration only when a handoff, cut to music, or spoken exchange depends on it.

## Build the Prompt

Return only the finished prompt by default. Keep model name, version, total duration, aspect ratio, resolution, and generation controls outside the prompt text. Replace all placeholders and omit unused lines.

### Single Action or Simple Change (One Line)

\`\`\`text
[Subject and starting position in setting and light]. [Action and visible result]. [Framing and camera response]. [Sound tied to action]. [Final image and hold].
\`\`\`

Example (text only):
> In soft window light, a potter lifts a wet blue bowl from a spinning wheel with both hands. Stay close at rim height and tilt up with the bowl until its rim meets her eyeline. The motor winds down. Hold on her eyes following a bead of water down the glaze.

Example (opening frame):
> A bead of water slips down the glaze. She turns the bowl a quarter turn to follow it, then catches the drop with her thumb. Ease closer until the wet thumbprint fills the frame. The wheel hums softly offscreen.

Example (opening and closing frames):
> From the opening pose, she steps backward onto the chalk mark and turns toward the window. Track back with her, slowing as her shoulders align with the closing frame. Her sleeve settles against the sill. Hold that composition in quiet room tone.

### Several Dependent Actions, Cuts, or Timed Lines (Multiline)

Use multiline structure for complex timed scenes, planned cuts, or multi-reference role changes:

\`\`\`text
[Continuous take or planned cuts, visual treatment and lighting]
[Reference roles and exclusions if needed]
[Opening framing, positions, prop count and ownership]
[Shot number if cutting] [Start–A] [Action, camera cue, visible result]
[Shot number if cutting] [A–B] [Inherited position, next action and reaction]
[Shot number if cutting] [B–End] [Payoff, final composition and residual motion]
[Sound across the scene, music or silence]
\`\`\`

- Use adjacent time ranges (\`0–2s\`, \`2–4s\`, \`4–6s\`) for fixed timing, or ordered cues ("on contact", "once the dust clears") for flexible pacing. Never state total runtime inside the prompt.
- Number **shots** when cutting; give each a framing, action, and landing image, carrying prior state across the cut.
- For **one take**, give the camera a continuous physically traversable route and keep crucial contact visible.
- Place synchronized sounds and speech beside the event; put overall mix/ambience on the last line.

## Direct What Changes Between Beats

- **Fast motion:** Show approach, contact, result, and recovery. Keep both contact surfaces visible through impact.
- **Materials:** State what drives motion and how it dissipates (e.g., wind gust lifting paper corner, mug pinning the other end, sheet settling flat).
- **Camera:** Define opening size, height, subject placement, visible trigger, path, and explicit stopping mark.
- **Continuity:** Track who holds what, in which hand, where it moved, and what changed. Across an obstruction, name exit side, direction, and reappearance. Preserve action axis unless a reversal is intentional.
- **Performance:** Show the observable trigger before the reaction (gaze shift, held breath, grip change).
- **Sound:** Tie clicks, splashes, and footsteps to contact; carry room tone across cuts in the same location; honor silence; leave space around speech.
- **Ending:** Specify final composition, residual motion, and settling point (or ongoing motion if extending).

## Use Supplied Material Precisely

Map references before writing the action, using the smallest set needed:
- Portrait/product still: identity, silhouette, material, printed details (leave out pose/background).
- Storyboard/rough 3D layout: positions, scale, sightlines, entrances/exits (replace gray blocks with final materials).
- Performance clip: pose sequence, tempo, contact, recovery (keep new camera/setting separate).
- Camera rehearsal: path, speed changes, stopping mark (replace stand-in subject).
- Audio recording: spoken track, voice timbre, musical accents, or ambience.

Template: \`Use [asset] for [specific feature] only. Leave out [unwanted feature]. [New setting and action]. [Camera, sound and ending].\`

Use the platform's label style when known (\`@Image1\` / \`@Video1\` / \`@Audio1\` on fal; \`@Image 1\` / \`@Video 1\` on ModelArk; plain-language roles if platform is unknown), numbering each media type from 1 in upload order.

### Dialogue and Sound

- **Generated dialogue:** Name the speaker, cue the line, put exact words in straight double quotes, specify language when needed, keep listener's mouth still, and show the response. Example: \`When the latch clicks, Inez turns to Omar and whispers, "Your turn." Omar nods without speaking.\`
- **Supplied dialogue recording:** When a recording contains the intended speech, designate it as the sole source of wording, timing, voice, and delivery. Never quote, transcribe, or paraphrase those words in the prompt (avoids double-speaking).
- **Voice-only sample:** Specify \`Use the sample only for [Name]'s voice.\` and write the new dialogue in quotes separately.

### Edit and Extend Templates

- **Edit:** \`Edit [source clip]. Preserve [camera move, hand motion, reflections, sound]. Replace/Change [specific target] during [visible interval or timestamps]. Keep [state at end of edit]. Leave the rest of the clip unchanged.\`
- **Extend forward:** \`Continue [source clip] with [boundary state already present] and [ongoing motion/camera drift/ambience]. [First unfinished movement and consequence]. [New landing].\` (Do not recap finished action.)
- **Extend backward:** \`Extend [source clip] backward. Start with [earlier state]. [Chronological lead-in] ending matching the opening frame. Keep [camera speed, gaze, sound] continuous.\`

## Targeted Fixes (One Failure at a Time)

- Impact happens offscreen -> Hold wider framing through contact.
- Prop switches hands after a cut -> Open the new shot naming current holder and hand.
- Reveal gets lost -> Reserve a separate beat for the visible reveal before the reaction.
- Camera overshoots -> Add a stopping mark ("stop when the dial fills the frame").
- Reference background leaks -> Explicitly restrict the asset to the needed feature and exclude its setting.
- Recorded line spoken twice -> Remove written line and make the recording the sole speech source.
- Continuation replays last action -> Replace recap with the first unfinished movement.
- Short action loops -> Recommend shortening external duration.

## Pre-Delivery Checklist

- Opening verb matches the intended job and names the right source clip.
- Every referenced asset exists, matches upload order, and has a single clear role.
- Cause appears before reaction; hands, props, and camera positions stay consistent across cuts and obstructions.
- Timed beats fit the available duration including pauses, contact sounds, and final hold.
- Each speaker has one source of words (no transcription of supplied dialogue audio).
- Unused template fields, setup notes, and generation settings are removed from the prompt.`;
