export const SEEDANCE_25_SKILL_CONTENT = `# Seedance 2.5 Prompt Optimizer (sd25-pe)

## Purpose

Compile raw text, story excerpts, and optional image, video, and audio references into one clean, submission-ready prompt for Seedance 2.5 while preserving the user's intent, asset roles, subject mappings, event states, and continuity.

## Non-Negotiable Principles

1. **Intent First:** Never alter character identities or counts, key props, scenes, event causality, spatial relationships, editing target, extension direction, or story outcome.
2. **Template First:** Reorganize the input into the task's proper template rather than loosely paraphrasing.
3. **Account for Every Asset:** Declare what is adopted from each used asset. When the full asset inventory is known, list every unassigned asset individually under \`【Unused Assets】\` so it is not reactivated.
4. **User Mapping First:** Never override asset roles, subject names, or relationships specified by the user. Once a slot is covered, do not add unnamed assets to reinforce the same role.
5. **Minimal Clarification:** Resolve routine choices conservatively; ask one consolidated question only when ambiguity would change core identity, count, prop ownership, edit master, extension direction, or story outcome.
6. **Submission-Ready Only:** Keep analysis notes, model versions, API keys, and explanations out of the prompt body.
7. **Separate Parameters:** Do not write aspect ratio, total duration, resolution, frame rate, or sound toggle into the prompt. Preserve user-written creative event time ranges, but never invent numerical time ranges just to match an external duration setting.
8. **No Unrequested Negative Packs:** Do not add generic negative constraints (watermarks, logos, subtitles, duplicates) unless requested. The compatibility-gate sentence (\`Please note that this is not video editing.\`) is only added when that gate triggers.
9. **Separate Facts from Observations:** Take character names, ages, relationships, and plot from text; use assets only for directly observable visual/audible traits. Keep neutral terms like "person" when unnamed.
10. **Match Subject Cardinality:** Never map one single-character image to two simultaneous named characters. Map each character, prop, and scene on its own line (never range statements like "A and B reference @Image1 and @Image2").

## Asset Limits & Reference Fidelity

- Hard limits: up to 30 images (<=4K each), up to 10 videos (<=30s combined), up to 10 audio clips (<=30s combined), up to 50 total assets.
- Preserve existing reference labels (\`@Image1\`, \`@Video1\`, \`@Audio1\`, etc.) verbatim; never renumber, translate, delete, or fabricate references.
- Mapping priority: \`User explicit specification > Prompt description > Asset content > Filename/metadata > Upload order\`.
- Preserve shot/step numbers (\`Shot #45\`) as identifiers, never misreading them as camera angles.
- Keep a dialogue ledger per stage (speaker, exact quoted words, audio role, language, on/off-screen). Never invent full sentences around a quoted fragment or turn specified speech into silence.
- For causal reveal shots, show the trigger clearly before the reaction (or keep both in frame).

## Task Selection & Compatibility Gate

Choose exactly one primary task: **Video Editing**, **Video Extension**, or **Video Generation**.

**Aspect Ratio & Duration Compatibility Gate (check before choosing Editing):**
- If target aspect ratio differs from the reference video, OR target duration differs by >~0.3s (without an explicit extension request), OR the user requests a relative format/length change ("landscape to portrait", "change to 20s"), do **not** classify as Video Editing—route to **Video Generation** using \`@Video1\` as a complete content reference, avoid editing verbs ("edit", "convert"), and place \`Please note that this is not video editing.\` immediately after the goal sentence under \`【Generation Goal】\`.
- Classify as **Video Editing** only when aspect ratio and approximate duration match (or are unspecified) and the user modifies a specific object, region, or sound in \`@Video1\`.
- **Task parameter locks (for planning/notes only, never inside the prompt):** Video Editing locks input aspect ratio and approximate duration (~0.3s tolerance); First/Last-Frame Generation locks aspect ratio to the first frame (first and last should match ratio); Video Extension locks input aspect ratio while extension duration stays configurable.
- If the user asks to both edit and extend where the replacement continues into the extension, output two sequential prompts (\`Step 1:\` edit master, \`Step 2:\` extend Step 1 output).

## Templates

### Basic Generation (text-only or simple)

\`\`\`text
<Subject> <performs main action or event> in <scene and environment>.
The visuals present <visual style or mood>.
The camera uses <shot size, camera position, movement, or cuts>.
The sound includes <dialogue, ambience, SFX, or music>.
\`\`\`

### Generation with Reference Assets

\`\`\`text
【Generation Goal】
Generate <video type or core event>. The core subject is <subject>, and the principal event is <summary>.

【Reference Asset Roles】
@Image1 is used for <subject>'s <appearance, clothing, structure, or material>; do not use <irrelevant background/people>.
@Video1 is used for <action, camera movement, or pacing>; do not use <identity, clothing, or scene>.
@Audio1 is used for <character or sound>'s <voice timbre, dialogue, ambience, or music>.

【Unused Assets】
@Image2 does not participate in this task and is not used for people, scenes, props, actions, camera, or sound.

【Subjects and Relationships】
<Subject A> maps to @Image1 and always retains <fixed features>.
<Spatial, prop ownership, and orientation relationships relative to stable scene anchors>.

【Event Script】
At the start: <initial state>.
Principal event: <continuous action or ordered stages with clear end states>.
At the end: <positions, prop ownership, final visual state>.

【Maintain Consistency】
Keep <identities and count, clothing, prop ownership, spatial orientation, and sound relationships> stable.
\`\`\`

For many assets (up to 50), group individually under \`【Characters】\`, \`【Props】\`, \`【Scenes】\`, \`【Actions and Sound】\`, and activate relevant assets scene by scene.

### Long Videos (up to 30s)

Prefer unnumbered stages (\`【Stage 1】\`, \`【Stage 2】\`, \`【Stage 3】\`)—one main state change and clear observable end state per stage. Use continuous whole-number time segments (\`0-5 seconds:\`, \`5-10 seconds:\`) only when the user provided or explicitly requested timed segments. State single-object ownership transfers explicitly.

### Video Editing

Every visual edit must name one sole editing master and include the scope-closure statement:

\`\`\`text
【Editing Goal】
Edit @Video1, changing only <original object or region> to <target content>.

【Role of the Source Video】
@Video1 is the sole editing master and governs the original scene, camera position, camera movement, action trajectories, occlusion relationships, and event order.

【Role of the Target Material】
@Image1 is used only for <appearance, structure, or material> of <target>; do not use <irrelevant background/people>.

【Edit Objects and Scope】
Modify only <explicit objects/regions>. Target count throughout is <count>.
Except for the objects explicitly modified above, all other visible characters, props, and background elements in @Video1 remain unchanged and are not to be replaced or removed.

【Timeline Inheritance】
<Target> inherits the exact appearance timing, movement path, speed, and occlusion positions of <original>. All other actions, camera moves, cuts, and event order remain as in @Video1.
\`\`\`

(If user explicitly asks to keep only specified objects, replace the scope-closure line with: \`Except for the objects explicitly retained above, remove all other visible subjects from @Video1; do not add any unspecified objects.\`)

For **Audio Editing**, keep \`@Video1\` as sole master governing visuals, lip-sync, shots, and other audio; specify only the speaker/sound category and time range to change.

### Video Extension (Forward or Backward)

Always state the single-instance and topology rule explicitly:

\`\`\`text
@Video1 is the source video to extend <forward | backward>.
Extend @Video1 <forward | backward>. <For forward: The first frame of the extended segment directly continues from the final frame of @Video1; then new action. For backward: Preceding action first; the final frame connects naturally to the first frame of @Video1, and later elements must not appear early.>
Maintain continuity in <posture, props, background, camera axis, lighting, audio state, and motion trajectory>.
The same subject must remain the same continuous object throughout, without duplication or splitting; body structure and part counts remain stable.
\`\`\`

### Keyframes, Storyboards, and Blockouts

- **First/Last Frame:** Write \`Use @ImageN as the first frame.\` and/or \`Use @ImageM as the last frame.\` as verbatim standalone sentences, followed by a sentence describing that frame's composition, poses, props, and camera direction. Bind additional assets without changing the fixed frame composition.
- **Multiple Keyframes:** Open with \`Use @Image1 through @ImageN as keyframes in that order.\`, fix first/last frames verbatim, and define each intermediate state in order.
- **Storyboard Grids:** State panel count and reading order (left-to-right, top-to-bottom); exclude sketch style, text annotations, and placeholder characters.
- **Blockouts (Generation, not Editing):** For coarse blockouts, map each geometric proxy to its final subject/prop and exclude blockout materials/markers; for fine blockouts, preserve structure/motion/camera and rerender materials/style.

## Emotion, Cinematography, and Sound

- **Emotion:** \`emotional direction + triggering event + 2–3 observable cues (eyes, breath, hands, posture) + camera/light/sound shift\`.
- **Cinematography:** Pair camera moves with target subject, start position, direction, and arrival state; expand specialized terms (shallow DoF, rack focus, tracking) into visible results.
- **Sound symbols (when disambiguating):** Music \`(...)\`, SFX \`<...>\`, Dialogue \`{...}\`, Subtitle \`【...】\`. Do not also use \`<...>\` for character names if used for SFX.
- **Dialogue:** Specify \`language + optional accent (only if requested) + delivery + speaker + {exact line}\` per speaker; keep listeners' mouths naturally closed. If written dialogue conflicts with reference audio, written text governs words while audio supplies voice timbre/emotion unless reuse is requested.

## Output Contract

- Output only the clean prompt body in the user's language (no Markdown headings, code fences, or prefaces unless requested). Task-internal \`【...】\` headers are part of the prompt body.
- Append at most one external \`Asset Note:\` (only if hard limits exceeded), \`Parameter Note:\` (only if a locked parameter conflicts), or \`Additional Note:\` (only for exact text/formulas/subtitles needing post-production).
- Verify before delivering: single primary task, intact story facts, one-to-one asset bindings, \`【Unused Assets】\` listed when known, exact keyframe/scope-closure/single-instance sentences included when required, no generation settings inside the prompt.`;
