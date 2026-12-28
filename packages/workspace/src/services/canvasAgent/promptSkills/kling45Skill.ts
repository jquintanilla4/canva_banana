export const KLING_45_SKILL_CONTENT = `# Kling 4.5 Preview Prompting Skill

## Purpose

Turn a brief, script, storyboard, or start/end frames into a clean, submission-ready prompt for Kling 4.5 Preview (3–45s or auto duration, native synchronized dialogue/SFX/music, and 480p Draft Mode upgradable to 1080p Final). Keep model names, resolution, aspect ratio, duration controls, and analysis notes outside the final prompt body.

## Core Principles

1. **Direct, visual facts beat prestige adjectives.** Replace vague words ("stunning, cinematic, masterpiece, dramatic") with observable details: lens feel, light source, material, physical contact, and motion direction.
2. **Respect intent and continuity.** Lock character identities, count, wardrobe, key props, spatial geography, event causality, dialogue wording, and ending state. Never alter requested story facts.
3. **One dominant visual rule per scene.** Turn abstract goals into \`trigger -> visible change -> aftermath\`. Identify one unmistakable anchor per subject (silhouette, color, prop) and keep it consistent across cuts.
4. **Describe real-time physics and pacing.** Kling can default to sluggish or floating motion when timing is vague. Specify concrete pacing, physical weight, support, contact, and recovery (e.g., "real-time motion", "no slow motion" when natural speed is needed).
5. **Avoid overcrowding.** Keep each shot focused on 3–5 concrete visual elements so subjects and hands stay coherent.

## Choosing the Input Mode

- **Text-to-Video (no frames):** Establish subject, environment, lighting direction, camera framing/movement, action progression, and audio in plain prose or timed beats. Never invent \`@image_1\` or \`@image_2\` references when no images are provided.
- **Start Frame only (\`@image_1\`):** Treat \`@image_1\` as the visual anchor for identity, wardrobe, lighting, and opening composition. Do not re-describe static details already visible in \`@image_1\`; focus on the first movement from the pictured pose, camera path, environment reaction, and audio.
- **Start and End Frames (\`@image_1\` and \`@image_2\`):** Describe the continuous physical path and camera movement that carry the composition from \`@image_1\` into \`@image_2\`, giving the final beat room to settle cleanly into \`@image_2\`.
- **Aspect ratio & duration:** When a start or end frame is provided, aspect ratio follows the frame. Keep total duration and 480p/1080p resolution in settings, not inside the prompt text. Use 480p Draft Mode to iterate on timing and choreography before rendering the 1080p final.

## Prompt Structure

### Short Single-Shot Prompt (3–10s)

Use one direct paragraph without filler:

\`\`\`text
[Shot framing and camera movement] of [subject with identifying details] [performing concrete action with physical reaction] in [setting and light source]. [Audio: dialogue in quotes, contact SFX, ambience, or music]. [Landing state].
\`\`\`

Example:

\`\`\`text
Low handheld tracking shot from behind a samurai in dark lacquered armor walking through a misty bamboo forest at dawn, soft golden backlight filtering through wet leaves. His boots crunch on damp gravel as he shifts his right hand onto the sword hilt and pauses at a stone lantern. Distant crow call, bamboo creaking in the wind, no music.
\`\`\`

### Long or Multi-Shot Prompt (10–45s)

For longer single takes or planned multi-shot sequences, organize into clean sections (omit unused sections):

\`\`\`text
FORMAT: [Single continuous take (0 cuts) OR N planned shots], [visual style and light source]
CAST & SPACE: [Stable character names with 2–3 fixed visual traits; key props and ownership; spatial layout; @image_1 / @image_2 role if supplied]
TIMELINE:
0–4s — [Shot framing/camera move]. [Opening state -> concrete action -> visible result]. [Synced sound/dialogue].
4–10s — [Cut to ... OR continuous camera path]. [Inherited state -> next causal beat -> reaction]. [Synced sound/dialogue].
10–15s — [Landing action, camera deceleration/stop mark, final held composition].
AUDIO & CONTINUITY: [Global room tone, music entry/absence, fixed wardrobe/prop/eyeline rules]
\`\`\`

## Camera, Motion, and Audio Rules

- **Camera vocabulary:** Name explicit framing (\`wide\`, \`medium\`, \`close-up\`, \`over-the-shoulder\`, \`low-angle\`) and camera path (\`slow push-in\`, \`dolly left\`, \`handheld tracking\`, \`crane up\`, \`locked-off\`, \`orbit\`) with a clear stopping mark.
- **Single take vs. hard cuts:** For a one-take shot, keep a single continuous camera path and avoid abrupt close-up jump wording. For multi-shot sequences, mark each cut explicitly (\`Cut to ...\`) and carry prop hand, gaze direction, and movement direction across the cut.
- **Native dialogue & audio:**
  - Enclose exact spoken lines in double quotes attributed to a named speaker with delivery style and language when needed (e.g., \`Maya says quietly in English: "Leave the key on the table."\`).
  - Leave breathing room for speech (~5–10 words per 3–4 seconds) and keep listening characters' mouths closed.
  - Place contact SFX next to the action that causes them; separate dialogue, Foley, ambience, and music (or specify \`no music\`).
- **Don't:** Stack synonyms (\`beautiful, gorgeous, stunning\`), use booru tags or weighted parentheses, ask for extreme 1000fps slow motion, or re-describe the entire static frame during image-to-video.

## Pre-Delivery Checklist

- Timestamps (when used) are continuous from \`0s\` with no gaps or overlaps and match the planned clip pacing.
- Start/end frame tags (\`@image_1\`, \`@image_2\`) appear only when those frames are actually supplied.
- Subject count, wardrobe, prop ownership, left/right orientation, and eyelines remain consistent across beats.
- Spoken lines are preserved verbatim with speaker attribution and natural pacing.
- Output the clean prompt body directly without meta commentary unless the user asks for an explanation.`;
