import type { CanvasAgentToolSpec } from './defineTool';
import { inspectTools } from './inspectTools';

export const canvasAgentToolSpecs: readonly CanvasAgentToolSpec[] = [
  ...inspectTools,
] as readonly CanvasAgentToolSpec[];
