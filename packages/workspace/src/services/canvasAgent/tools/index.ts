import type { CanvasAgentToolSpec } from './defineTool';
import { inspectTools } from './inspectTools';
import { promptTools } from './promptTools';
import { selectionTools } from './selectionTools';
import { settingsTools } from './settingsTools';
import { generationTools } from './generationTools';
import { jobTools } from './jobTools';
import { arrangeTools } from './arrangeTools';
import { tidyTools } from './tidyTools';

export const canvasAgentToolSpecs: readonly CanvasAgentToolSpec[] = [
  ...inspectTools,
  ...selectionTools,
  ...promptTools,
  ...settingsTools,
  ...generationTools,
  ...jobTools,
  ...arrangeTools,
  ...tidyTools,
] as readonly CanvasAgentToolSpec[];
