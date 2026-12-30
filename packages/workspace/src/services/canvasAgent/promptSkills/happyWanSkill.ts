export const HAPPYWAN_SKILL_CONTENT = `# HappyWan and HappyWan Prime Prompting Skill

Use this guide for HappyWan and HappyWan Prime (2–45s or auto duration, native synchronized audio, up to 50 images / 10 videos / 10 audio clips). Keep model selection and generation settings outside the prompt.

## Choose the Task

Infer the task from the brief and attachments. Ask only about ambiguities that change the result (for example, whether a photo is the opening frame or a likeness reference).

- **Text to video:** Place the subject in a scene and describe what happens in causal order. Add framing, light, and sound where they change the result.
- **First frame, last frame, or both:** Start from the supplied pose, work toward the landing pose, or connect the two with plausible movement. Respect the frame composition. Describe what moves and how the camera follows. Do **not** write \`@Image1\` or \`@Image2\` in the prompt for first/last-frame-only generation—refer to the supplied frames in plain prose; \`@ImageN\` tags are reserved for Reference-to-Video inputs.
- **Reference to video:** Generate a new scene. Assign each asset an explicit job. A likeness or style reference leaves the opening composition free.
- **Edit:** Identify the source clip, the object or sound to change, and what must stay intact. For a local edit, specify the source time range and preserve everything outside it. For dialogue replacement, name the speaker and give the exact replacement line.
- **Extend:** Always begin the prompt with \`Extend @Video1\` and the direction (before, after, or both), even before a multi-shot overview. Match direction of travel, pose, camera speed, and sound at the join. Describe new action without replaying the source.

## Bind the References

Preserve the interface's asset labels for Reference-to-Video, Edit, and Extend inputs (never use \`@Image1\`/\`@Image2\` when only start/end frames are supplied). Count from 1 **within each media type** in upload order: an image, a video, another image, and an audio clip become \`@Image1\`, \`@Video1\`, \`@Image2\`, and \`@Audio1\`. Keep existing labels (such as \`@图1\` or \`@视频1\`) verbatim. Never invent uploads. Confirm the mapping if two assets could swap roles.

State which feature to borrow, where it applies, and what to ignore. Put shared assignments up front and shot-specific instructions in the relevant shot. For a motion clip, distinguish actor movement from camera movement and cutting rhythm. For a storyboard grid, specify panel reading order. For audio, distinguish voice quality from spoken words, timing, or ambience.

### Complex Camera Moves (Blockout / Rehearsal)

When given a rough animation or simple-shape camera reference, specify which camera path and timing to borrow, bind character appearance to a separate image, and describe what replaces the shapes:

> Follow @Video1 only for the camera path and timing. Use @Image1 for the conductor's appearance. Replace the blockout shapes with an iron footbridge and a glass station roof. Sweep under the bridge and rise to meet the conductor at eye level.

### Keeping a Cast Consistent Across Cuts

Give each recurring person a distinct identity reference and use a separate image for the location. Reuse the same role names across cuts. If a location image supplies layout only, state that and choose framing independently per shot:

> Use @Image1 for the conductor and @Image2 for the passenger. Take only the station layout from @Image3. Open tight on the passenger folding a ticket. Cut to a wide view from across the tracks as the conductor steps down beside the passenger.

When a character changes outfits across scenes, bind each matching image to its scene and state explicitly that both images depict the same person with consistent face and hairstyle.

## Write the Prompt

Default to one line of natural prose for a single shot. For several shots or complex references, use separate lines in this order, omitting unused parts:

1. **Overview:** Visual style, central event, and tone in one sentence.
2. **References:** Map assets to people, objects, locations, movement, or sound.
3. **Overall setup:** Layout, lighting, recurring props, wardrobe, voices, and constraints that hold throughout.
4. **Shots:** Number each shot. Give starting position, action, visible result, framing or camera move, and sound cue. Carry gaze, screen direction, and prop ownership across cuts.

- Use shot numbers alone unless precise timing matters. For timed cuts, confirm duration if needed and use consecutive ranges that fit it. Distinguish source timestamps from output shot times.
- For an unbroken long take (up to 45s), state explicitly \`Single continuous shot, no cuts\` and describe a continuous physical camera path rather than hard-cut framing jumps.
- Omit standalone clip length and technical parameters from the prompt text and keep prompts within the canvas assistant’s 12,000-character limit, even though HappyWan accepts up to 25,000.
- Show emotion through observable behavior. Attribute quoted dialogue to a named speaker, specify delivery or language when relevant, and leave room for reactions. If speech feels rushed, shorten the line or give it a longer beat.
- Tie sounds to visible events. Pair exclusions with what should remain (e.g., \`No music. Keep the wheel clicks and street noise.\`).

## Worked Examples

### Text to Video

> In a sunlit repair shop, a mechanic spins a bicycle wheel and leans in. Track slowly toward the rim. A click repeats with each turn. Her eyes narrow as she stops the wheel with one finger and the clicking cuts out.

### First and Last Frames

> The folded paper boat slips from the fingertips and lands upright in the gutter. Tilt down with it, then ease into the supplied final framing as the current carries it toward the grate.

### Mixed References and Timed Cuts

\`\`\`text
A quiet documentary scene follows a projectionist bringing an old cinema back to life.

Use @Image1 for the projectionist's face and jacket, @Image2 for the booth layout and @Audio1 for her speaking voice only.

Keep the projector on screen right. The booth stays dim, lit by a small amber lamp.

Shot 1 (0:00–0:04). Medium side view. She reaches right and flips the switch. The motor sputters, then catches.

Shot 2 (0:04–0:09). Cut to her profile, still facing right. Borrow only the slow push-in from @Video1. A beam lights her cheek. Over the steady motor hum she whispers, "There you are."
\`\`\`

### Local Edit

> From 0:02 to 0:05 in @Video1, change only the reflection in the window to a passing train. Preserve the actor, camera path and original sound. Leave the rest of the clip unchanged.

### Extension

> Extend @Video1 forward. A quiet documentary follows a cyclist through a stone arch.
> Shot 1. The cyclist keeps rolling left at the same speed as the camera tracks alongside.
> Shot 2. Cut to a low angle on the wheels as she coasts under the arch and the tire noise begins to echo.

## Settings Notes (Keep Outside the Prompt)

- Generation supports automatic duration or 2–45 seconds; use a fixed duration for a precisely scheduled sequence.
- For edits, keep aspect ratio adaptive and let duration follow the source clip.
- For extensions, keep aspect ratio adaptive and supply the source video; one-way extension returns only the new segment.`;
