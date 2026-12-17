import { useCallback, useMemo, useRef, useState, type ComponentProps } from 'react';
import type { Translate } from '../../../localization/index.mjs';
import type { Canvas } from '../components/Canvas';
import type { Toolbar } from '../components/Toolbar';
import { getDefaultIdeogram46ContextWindowBox, validateIdeogram46ContextWindowBox } from '../services/ideogram46Config';
import {
  addStrokes, captureContextWindow, captureRegions, clearDrawing, getPictureSize, getRegions, listDrawings, readStrokes, type RegionMentions,
} from '../services/nodeGraph/drawings';
import { getPurposeDrawing, getRegionGuide, type NodeEditPurpose, type NodeEditTarget } from '../services/nodeGraph/editTargets';
import type { NodeRecipe } from '../services/nodeGraph/types';
import { Tool, type AppMode, type FluxImageBoundingBox, type FluxImageLayoutAnchor, type Ideogram46ContextWindowBox, type Path } from '../types';
import type { CommitOverrides } from './useCanvasHistory';
import type { NodeGraphEdits } from './useNodeGraphEdits';

type CanvasProps = ComponentProps<typeof Canvas>;
type ToolbarProps = ComponentProps<typeof Toolbar>;

type EditToolState = { tool: Tool; appMode: AppMode; tools: ReadonlySet<Tool> };

const TOOL_STATES: Record<NodeEditPurpose, EditToolState> = {
  mask: { tool: Tool.BRUSH, appMode: 'ANNOTATE', tools: new Set([Tool.BRUSH, Tool.ERASE, Tool.PAN]) },
  regions: { tool: Tool.BOUNDING_BOXES, appMode: 'CANVAS', tools: new Set([Tool.BOUNDING_BOXES, Tool.PAN]) },
  contextWindow: { tool: Tool.PAN, appMode: 'CANVAS', tools: new Set([Tool.PAN]) },
  freeSelect: { tool: Tool.FREE_SELECTION, appMode: 'CANVAS', tools: new Set([Tool.FREE_SELECTION, Tool.SELECTION, Tool.PAN]) },
  crop: { tool: Tool.SELECTION, appMode: 'CANVAS', tools: new Set([Tool.SELECTION, Tool.PAN]) },
  transform: { tool: Tool.SELECTION, appMode: 'CANVAS', tools: new Set([Tool.SELECTION, Tool.PAN]) },
  svg: { tool: Tool.SELECTION, appMode: 'CANVAS', tools: new Set([Tool.SELECTION, Tool.PAN]) },
  timeline: { tool: Tool.SELECTION, appMode: 'CANVAS', tools: new Set([Tool.SELECTION, Tool.PAN]) },
};

export const getEditToolState = (purpose: NodeEditPurpose): EditToolState => TOOL_STATES[purpose];

const NO_PATHS: Path[] = [];
const NO_IDS: string[] = [];
const ignore = (): void => {};

type Session = { flowId: string; purpose: NodeEditPurpose };
type StrokeDraft = { paths: Path[]; savedCount: number };

type NodeDrawingArgs = {
  session: Session | null;
  target: NodeEditTarget | null;
  edits: NodeGraphEdits;
  onCommit: (overrides?: CommitOverrides) => void;
  t: Translate;
};

export type NodeDrawing = {
  canvasProps: Partial<CanvasProps>;
  toolbarProps: Partial<ToolbarProps>;
  tool: Tool | null;
  appMode: AppMode | null;
  changeTool: (tool: Tool) => void;
  reset: (tool: Tool | null) => void;
};

const sizeOf = (box: FluxImageLayoutAnchor, maxWidth: number, ratio: number) => {
  const width = Math.min(box.width, maxWidth);
  return { x: box.x, y: box.y, width, height: width / ratio };
};

export function useNodeDrawing({ session, target, edits, onCommit, t }: NodeDrawingArgs): NodeDrawing {
  const [tool, setTool] = useState<Tool | null>(null);
  const [draft, setDraft] = useState<StrokeDraft | null>(null);
  const [anchor, setAnchor] = useState<FluxImageLayoutAnchor | null>(null);
  const [boxDraft, setBoxDraft] = useState<Ideogram46ContextWindowBox | null>(null);
  const latestDraft = useRef<{ strokes: StrokeDraft | null; box: Ideogram46ContextWindowBox | null }>({ strokes: null, box: null });

  const holdStrokes = useCallback((strokes: StrokeDraft | null) => {
    latestDraft.current = { ...latestDraft.current, strokes };
    setDraft(strokes);
  }, []);
  const holdBox = useCallback((box: Ideogram46ContextWindowBox | null) => {
    latestDraft.current = { ...latestDraft.current, box };
    setBoxDraft(box);
  }, []);
  const reset = useCallback((nextTool: Tool | null) => {
    setTool(nextTool);
    holdStrokes(null);
    holdBox(null);
    setAnchor(null);
  }, [holdBox, holdStrokes]);

  const toolState = session && getEditToolState(session.purpose);
  const changeTool = useCallback((next: Tool) => {
    if (toolState?.tools.has(next)) setTool(next);
  }, [toolState]);

  const drawing = session ? getPurposeDrawing(session.purpose) : undefined;
  const recipe = drawing ? target?.recipe : undefined;
  const item = target?.item;
  const flowId = session?.flowId;
  const update = useCallback((change: (recipe: NodeRecipe) => NodeRecipe) => {
    if (flowId !== undefined) edits.updateRecipe(flowId, change);
  }, [edits, flowId]);

  const saved = useMemo(() => (drawing === 'strokes' && recipe && item ? readStrokes(recipe, item) : NO_PATHS), [drawing, item, recipe]);
  const strokeProps: Partial<CanvasProps> = {
    paths: draft?.paths ?? saved,
    onPathsChange: paths => holdStrokes({ paths, savedCount: latestDraft.current.strokes?.savedCount ?? saved.length }),
    onCommit: overrides => {
      const { strokes } = latestDraft.current;
      if (!strokes || !item) {
        onCommit(overrides);
        return;
      }
      holdStrokes(null);
      update(current => addStrokes(current, strokes.paths.slice(strokes.savedCount), item));
    },
  };

  const regions = recipe ? getRegions(recipe) : [];
  const changeRegions = (change: (regions: readonly FluxImageBoundingBox[]) => readonly FluxImageBoundingBox[], mentions?: RegionMentions) => (
    update(current => captureRegions(current, change(getRegions(current)), item, mentions))
  );
  const guide = drawing === 'regions' && recipe ? getRegionGuide(recipe, item) : null;
  const frame = guide && (anchor ? sizeOf(anchor, guide.maxWidth, guide.ratio) : guide.frame);
  const boundingBoxes: CanvasProps['boundingBoxes'] = guide ? {
    ratio: guide.ratio,
    ratioLabel: guide.ratioLabel ?? t('picker.auto'),
    maxWidth: guide.maxWidth,
    regions,
    frame: frame ?? undefined,
    onChangeFrame: setAnchor,
    onMoveFrame: ({ x, y }) => setAnchor({ x, y, width: frame?.width ?? guide.maxWidth }),
    onSave: (region, index) => {
      const previous = index === null ? undefined : regions[index];
      changeRegions(
        current => (index === null ? [...current, region] : current.map((box, position) => (position === index ? region : box))),
        previous && previous.label !== region.label ? { rename: { from: previous.label, to: region.label } } : undefined,
      );
    },
    onDelete: index => changeRegions(current => current.filter((_, position) => position !== index), { remove: regions[index] ? [regions[index].label] : [] }),
    onChangeBounds: (label, box) => changeRegions(current => current.map(region => (region.label === label ? { ...region, box } : region))),
    onDeleteLayout: () => changeRegions(() => [], { remove: regions.map(({ label }) => label) }),
  } : undefined;

  const savedBox = recipe?.options.ideogram46ContextWindowBox;
  const defaultBox = drawing === 'contextWindow' && item ? getDefaultIdeogram46ContextWindowBox(getPictureSize(item)) : undefined;
  const isSavedBoxValid = item !== undefined && validateIdeogram46ContextWindowBox(savedBox, getPictureSize(item)).valid;
  const shownBox = boxDraft ?? (isSavedBoxValid ? savedBox : defaultBox);
  const saveBox = (box: Ideogram46ContextWindowBox) => {
    holdBox(null);
    if (item) update(current => captureContextWindow(current, box, item));
  };
  const ideogramContextWindow: CanvasProps['ideogramContextWindow'] = drawing === 'contextWindow' && item && shownBox ? {
    image: item,
    box: shownBox,
    onChange: holdBox,
    onCommit: () => {
      const { box } = latestDraft.current;
      if (box) saveBox(box);
    },
    onReset: () => {
      if (defaultBox) saveBox(defaultBox);
    },
  } : undefined;

  if (!session || !toolState) return { canvasProps: {}, toolbarProps: {}, tool: null, appMode: null, changeTool, reset };

  const activeTool = tool ?? toolState.tool;
  const canvasProps: Partial<CanvasProps> = {
    tool: activeTool,
    appMode: toolState.appMode,
    drawingKey: `${session.flowId}:${session.purpose}`,
    boundingBoxes,
    ideogramContextWindow,
    paths: NO_PATHS,
    onPathsChange: ignore,
    ...(drawing === 'strokes' ? strokeProps : {}),
    ...(drawing ? { selectedImageIds: NO_IDS, onImageSelect: ignore, onSelectionReplace: ignore } : {}),
  };
  const hasStrokes = recipe !== undefined && listDrawings(recipe).some(({ kind }) => kind === 'strokes');
  const toolbarProps: Partial<ToolbarProps> = {
    activeTool,
    appMode: toolState.appMode,
    onToolChange: changeTool,
    onModeChange: ignore,
    limits: { tools: toolState.tools, reason: t('nodes.edit.finishFirst') },
    onClear: () => {
      holdStrokes(null);
      update(current => clearDrawing(current, 'strokes'));
    },
    hasClearablePaths: drawing === 'strokes' && hasStrokes,
    ...(drawing ? {
      selectedMediaCount: 0, isObjectSelected: false, isResizeDisabled: true, isBackgroundRemovalDisabled: true, cameraSettingsEnabled: false,
    } : {}),
  };
  return { canvasProps, toolbarProps, tool: activeTool, appMode: toolState.appMode, changeTool, reset };
}
