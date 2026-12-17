# Claude guidelines

Follow the project guidelines in AGENTS.md, loaded here in full:

@AGENTS.md

## No code comments

- Do not add code comments, including inline, trailing, block, or documentation comments.
- Use clear names, types, and small functions to make code understandable without comments.

## UI localization

- For every new UI label, tooltip, or validation message, add a stable key to the [shared translation catalogs](packages/localization/) and reference it from the UI. Add the same key and placeholders to every supported locale.
- When editing an older control that finds translations by its English wording, migrate that control to a stable key as part of the same change.
- Apply translations when rendering UI text. Preserve backend request values, model IDs, and stored option values.

## Build for people and the assistant

- Every new feature and model must work for people in the UI and for the canvas assistant, in the same change. Follow [Build for people and the assistant](AGENTS.md#build-for-people-and-the-assistant) in AGENTS.md.
- A feature is not done until you have asked the assistant to use it in the running app.

## Build for every view

- Every new feature and model must work in the canvas, the node view, and the split view, in the same change. Follow [Every view](AGENTS.md#every-view) in AGENTS.md.
- Decide whether it needs a node, a node setting, or an item action. If it does not belong in the node view, write down why in the [parity table](docs/node-view-plan.md#parity-with-the-canvas).
- A feature is not done until you have tried it in all three views in the running app.
