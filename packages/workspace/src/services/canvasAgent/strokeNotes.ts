import type { CanvasAgentHost } from './types';

export const describeStrokesLeftBehind = (host: CanvasAgentHost): { strokes?: string } => (
  host.getStrokeCount() > 0
    ? { strokes: 'Drawn strokes stay where they are on the canvas when a picture moves or changes size, so they may no longer sit on the right spot. Check with view_items, and draw them again if needed.' }
    : {}
);
