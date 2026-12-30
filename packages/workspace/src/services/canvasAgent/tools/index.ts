import type { CanvasAgentToolSpec } from './defineTool';
import { inspectTools } from './inspectTools';
import { promptTools } from './promptTools';
import { selectionTools } from './selectionTools';
import { settingsTools } from './settingsTools';
import { generationTools } from './generationTools';
import { jobTools } from './jobTools';
import { arrangeTools } from './arrangeTools';
import { editTools } from './editTools';
import { noteTools } from './noteTools';
import { drawTools } from './drawTools';
import { mediaTools } from './mediaTools';
import { separateStemsTool } from './stemTools';
import { cameraSettingsTool } from './cameraTools';
import { canvasFilesTool } from './fileTools';
import { tidyTools } from './tidyTools';
import { csvBatchTools } from './csvBatchTools';
import { visionTools } from './visionTools';
import { debugLogTools } from './debugLogTools';
import { accessibilityTools } from './accessibilityTools';
import { viewTools } from './viewTools';
import { nodeTools } from './nodeTools';
import { rerunTools } from './rerunTools';
import { imageExtraTools } from './imageExtraTools';
import { chromeTools } from './chromeTools';
import { snapshotFileTools } from './snapshotFileTools';
import { replaceCanvasTools } from './replaceCanvasTools';

export const canvasAgentToolSpecs: readonly CanvasAgentToolSpec[] = [
  ...inspectTools,
  ...selectionTools,
  ...promptTools,
  ...settingsTools,
  ...generationTools,
  ...jobTools,
  ...arrangeTools,
  ...editTools,
  ...noteTools,
  ...drawTools,
  ...mediaTools,
  separateStemsTool,
  cameraSettingsTool,
  canvasFilesTool,
  ...tidyTools,
  ...csvBatchTools,
  ...visionTools,
  ...debugLogTools,
  ...accessibilityTools,
  ...viewTools,
  ...nodeTools,
  ...rerunTools,
  ...imageExtraTools,
  ...chromeTools,
  ...snapshotFileTools,
  ...replaceCanvasTools,
] as readonly CanvasAgentToolSpec[];
