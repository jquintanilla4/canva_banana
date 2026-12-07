import type { CanvasAgentToolSpec } from './defineTool';
import { inspectTools } from './inspectTools';
import { promptTools } from './promptTools';
import { selectionTools } from './selectionTools';
import { settingsTools } from './settingsTools';
import { generationTools } from './generationTools';

export const canvasAgentToolSpecs: readonly CanvasAgentToolSpec[] = [
  ...inspectTools,
  ...selectionTools,
  ...promptTools,
  ...settingsTools,
  ...generationTools,
] as readonly CanvasAgentToolSpec[];
