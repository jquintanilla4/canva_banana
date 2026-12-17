import type { ImageContent } from '@earendil-works/pi-ai';
import { Type } from 'typebox';
import { Tool, type CanvasImage, type FluxImageBoundingBox, type Path } from '../../../types';
import { FLUX_3_TEXT_TO_IMAGE_MODEL_ID, FLUX_IMAGE_BOX_DESCRIPTION_MAX_LENGTH, FLUX_IMAGE_MAX_BOUNDING_BOXES, isFluxImageBoxLabel } from '../../flux3ImageConfig';
import { buildStrokePath, eraserTouches, usesArea, type FractionArea, type StrokeRequest } from '../strokeShapes';
import type { AgentBoundingBoxes, CanvasAgentHost, CanvasEdit } from '../types';
import type { ResultCard } from '../transcriptTypes';
import { AgentToolError, defineTool } from './defineTool';
import { assertCanvasIdle } from './editTools';
import { assertKnownIds } from './paidRun';

const MAX_STROKES = 40;
const MAX_STROKE_POINTS = 200;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const AREA_TOLERANCE = 0.0001;

const areaSchema = Type.Object({
  left: Type.Number({ minimum: 0, maximum: 1 }),
  top: Type.Number({ minimum: 0, maximum: 1 }),
  width: Type.Number({ minimum: 0.005, maximum: 1 }),
  height: Type.Number({ minimum: 0.005, maximum: 1 }),
});

const round = (value: number) => Math.round(value * 1000) / 1000;

const requireAreaInside = (area: FractionArea, name: string) => {
  if (area.left + area.width > 1 + AREA_TOLERANCE || area.top + area.height > 1 + AREA_TOLERANCE) {
    throw new AgentToolError('area_outside', `${name} goes past the edge of the picture: left + width and top + height must each be at most 1.`);
  }
};

const canvasEditCard = (action: 'drawStrokes' | 'boundingBoxes', editId: string | null, itemCount: number): { card?: ResultCard } => (
  editId ? { card: { kind: 'canvasEdit', action, itemCount, editId } } : {}
);

const requireStroke = (stroke: StrokeRequest, index: number) => {
  const name = `Stroke ${index + 1}`;
  if (stroke.color !== undefined && !HEX_COLOR.test(stroke.color)) throw new AgentToolError('invalid_color', `${name}: color must be a hex colour like #ff0000.`);
  if (usesArea(stroke.shape)) {
    if (!stroke.area) throw new AgentToolError('missing_area', `${name} has no area. Read the position with view_grid, then send the stroke with its area, for example {"shape":"${stroke.shape}","area":{"left":0.2,"top":0.3,"width":0.25,"height":0.4}}. The numbers are fractions of the picture.`);
    requireAreaInside(stroke.area, name);
  } else if (!stroke.points || stroke.points.length < (stroke.shape === 'arrow' ? 2 : 1)) {
    throw new AgentToolError('missing_points', `${name}: ${stroke.shape} needs points, a list of [x, y] fractions of the picture${stroke.shape === 'arrow' ? ' from the tail to the tip' : ''}.`);
  }
};

const requirePicture = (host: CanvasAgentHost, itemId: string): CanvasImage => {
  assertKnownIds(host, [itemId]);
  const item = host.getSnapshot().items.find(candidate => candidate.id === itemId) as CanvasImage;
  if (item.mediaType !== 'image') throw new AgentToolError('not_a_picture', 'Strokes guide image edits, so they can be drawn only on a picture.');
  return item;
};

const enterAnnotateMode = async (host: CanvasAgentHost) => {
  const { drawing } = host.getChromeState();
  if (drawing.appMode === 'ANNOTATE') return false;
  if (!drawing.canAnnotate) {
    throw new AgentToolError('annotate_unavailable', 'The active model does not use drawn strokes. Choose another image model with set_generation_settings first.');
  }
  if (host.getStrokeCount() > 0) {
    throw new AgentToolError('strokes_would_be_cleared', 'Turning on Annotate mode clears the strokes already on the canvas. Ask the user first, then clear them with clear_strokes and try again.', { strokes: host.getStrokeCount() });
  }
  host.setDrawing({ appMode: 'ANNOTATE' });
  await host.waitForRender();
  if (host.getChromeState().drawing.appMode !== 'ANNOTATE') throw new AgentToolError('annotate_unavailable', 'Annotate mode could not be turned on.');
  return true;
};

const GRID_GUIDE = 'The picture has grid lines at every tenth. Labels along the top and middle give the distance from the left edge; labels along the sides give the distance from the top. Read between the lines for hundredths.';

const gridPicture = (host: CanvasAgentHost, itemId: string): { images: ImageContent[] } => {
  const thumbnail = host.getItemThumbnail(itemId, { grid: true });
  return { images: thumbnail?.ok ? [{ type: 'image', data: thumbnail.data, mimeType: thumbnail.mimeType }] : [] };
};

export const viewGridTool = defineTool({
  name: 'view_grid',
  toolClass: 'read',
  description: 'Look at one picture with a numbered grid over it, to read positions for draw_strokes. The grid is only for you; it is not added to the picture. Call this before draw_strokes.',
  parameters: Type.Object({ itemId: Type.String({ maxLength: 128 }) }),
  run: ({ itemId }, { host }) => {
    requirePicture(host, itemId);
    const { images } = gridPicture(host, itemId);
    return { result: { itemId, guide: images.length > 0 ? GRID_GUIDE : 'The picture could not be shown.' }, images };
  },
});

const describeErased = (before: readonly Path[], added: readonly Path[]) => {
  if (!added.some(path => path.tool === Tool.ERASE)) return {};
  const all = [...before, ...added];
  const touched = all.filter((path, index) => path.tool !== Tool.ERASE && all.some((eraser, position) => (
    position >= before.length && position > index && eraser.tool === Tool.ERASE && eraserTouches(eraser, path)
  )));
  return {
    erased: {
      strokesTouched: touched.map(path => path.color),
      ...(touched.length === 0 ? { message: 'The eraser touched no stroke.' } : {}),
      ...(touched.length > 1 ? { warning: 'The eraser cut into more than one stroke; the list has the colour of each. If one of them should have stayed whole, call undo_last_change and erase a smaller area, or follow the line of the unwanted stroke with freehand.' } : {}),
    },
  };
};

export const drawStrokesTool = defineTool({
  name: 'draw_strokes',
  toolClass: 'free',
  description: 'Draw brush strokes on a picture to mark what an image edit should change, the way the user does with the brush in Annotate mode. Positions are fractions of the picture from its top-left corner: 0 is the left or top edge, 1 the right or bottom edge. Call view_grid first to read the exact spot. The result shows the picture with the strokes and the grid, so check that each stroke is where it should be. shape "ellipse" and "rectangle" outline an area; "arrow" follows points from tail to tip; "freehand" follows points, and one point makes a dot. thickness is a fraction of the shorter side (0.01 when left out) and color is a hex colour (the user\'s brush colour when left out). erase: true rubs out strokes, never the picture: everything inside a rectangle or ellipse, or along the points. To correct a stroke you just drew, call undo_last_change and draw it again instead of erasing. New strokes join the ones already there. One undo reverts the whole call.',
  parameters: Type.Object({
    itemId: Type.String({ maxLength: 128 }),
    strokes: Type.Array(Type.Object({
      shape: Type.Union([Type.Literal('freehand'), Type.Literal('arrow'), Type.Literal('rectangle'), Type.Literal('ellipse')]),
      points: Type.Optional(Type.Array(Type.Array(Type.Number({ minimum: 0, maximum: 1 }), { minItems: 2, maxItems: 2 }), { minItems: 1, maxItems: MAX_STROKE_POINTS })),
      area: Type.Optional(areaSchema),
      color: Type.Optional(Type.String({ maxLength: 7 })),
      thickness: Type.Optional(Type.Number({ minimum: 0.001, maximum: 0.5 })),
      erase: Type.Optional(Type.Boolean()),
    }), { minItems: 1, maxItems: MAX_STROKES }),
  }),
  run: async ({ itemId, strokes }, { host }) => {
    const requests: readonly StrokeRequest[] = strokes;
    requirePicture(host, itemId);
    requests.forEach(requireStroke);
    assertCanvasIdle(host);
    const switched = await enterAnnotateMode(host);
    const picture = requirePicture(host, itemId);
    const { brushColor } = host.getChromeState().drawing;
    const before = [...host.getStrokes()];
    const paths = requests.map(request => buildStrokePath(request, picture, brushColor));
    const editId = await host.applyCanvasEdit({ kind: 'addStrokes', paths });
    return {
      result: {
        drawn: editId ? requests.length : 0,
        itemId,
        strokesOnCanvas: host.getStrokeCount(),
        ...describeErased(before, paths),
        undo: requests.length > 1
          ? `undo_last_change removes all ${requests.length} strokes of this call. If one is in the wrong place or unwanted, undo and draw the others again.`
          : 'If this stroke is in the wrong place, call undo_last_change and draw it again.',
        ...(switched ? { mode: 'Annotate mode is now on. Going back to Canvas mode clears the strokes.' } : {}),
        check: `${GRID_GUIDE} Look at whether each stroke sits on its target.`,
        next: 'edit_image with this picture as sourceId sends them along: say in the prompt what the marks mean, and ask for a result without the marks.',
      },
      ...canvasEditCard('drawStrokes', editId, requests.length),
      ...gridPicture(host, itemId),
    };
  },
});

const toArea = ({ xMin, yMin, xMax, yMax }: FluxImageBoundingBox['box']): FractionArea => (
  { left: round(xMin), top: round(yMin), width: round(xMax - xMin), height: round(yMax - yMin) }
);

const toBox = ({ left, top, width, height }: FractionArea): FluxImageBoundingBox['box'] => (
  { xMin: left, yMin: top, xMax: Math.min(1, left + width), yMax: Math.min(1, top + height) }
);

export const describeRegions = (regions: readonly FluxImageBoundingBox[]) => regions.map(({ label, description, box }) => ({ label, description, area: toArea(box) }));

const sameLabel = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();

const cleanLabel = (label: string) => label.trim().replace(/^@/, '');

const AUTO_SHAPE_NOTE = 'auto gives a new image a 1:1 shape and an edit the shape of its source picture. Areas follow that shape, so set an aspect ratio when it matters.';

const describeBoxes = ({ available, aspectRatio, regions }: AgentBoundingBoxes) => ({
  boxes: describeRegions(regions),
  ...(available ? { aspectRatio, ...(aspectRatio === 'auto' ? { shape: AUTO_SHAPE_NOTE } : {}), next: 'The boxes guide the next image. Mention a box in the prompt as @label.' }
    : regions.length > 0 ? { inUse: false, message: 'These boxes are saved but not used by the active model or mode.' } : {}),
});

const requireBoxesAvailable = (host: CanvasAgentHost) => {
  if (host.getBoundingBoxes().available) return;
  if (host.modelNamesHidden()) throw new AgentToolError('boxes_unavailable', 'The active model or mode does not use bounding boxes.');
  throw new AgentToolError('boxes_unavailable', 'Bounding boxes work only with FLUX 3.1 images outside presentation mode. If the user wants boxes, choose that model with set_generation_settings and try again.', { modelId: FLUX_3_TEXT_TO_IMAGE_MODEL_ID });
};

const requireLabel = (label: string) => {
  const cleaned = cleanLabel(label);
  if (!isFluxImageBoxLabel(cleaned)) {
    throw new AgentToolError('invalid_label', `"${cleaned.slice(0, 64)}" cannot be a label. Start with a letter A-Z and use only English letters, numbers or underscores; names like image1 are taken. The description can be in any language.`);
  }
  return cleaned;
};

const requireDescription = (description: string, label: string) => {
  const cleaned = description.trim();
  if (!cleaned) throw new AgentToolError('missing_description', `Box ${label} needs a description of what should appear there.`);
  if (Array.from(cleaned).length > FLUX_IMAGE_BOX_DESCRIPTION_MAX_LENGTH) {
    throw new AgentToolError('description_too_long', `The description of box ${label} must be at most ${FLUX_IMAGE_BOX_DESCRIPTION_MAX_LENGTH} characters.`);
  }
  return cleaned;
};

type BoxRequest = { label: string; description?: string; area?: FractionArea };

type BoxPatch = { label: string; description?: string; box?: FluxImageBoundingBox['box'] };

const toPatch = (request: BoxRequest): BoxPatch => {
  const label = requireLabel(request.label);
  if (request.area) requireAreaInside(request.area, `Box ${label}`);
  return {
    label,
    ...(request.description === undefined ? {} : { description: requireDescription(request.description, label) }),
    ...(request.area ? { box: toBox(request.area) } : {}),
  };
};

const mergeBox = (regions: readonly FluxImageBoundingBox[], patch: BoxPatch): readonly FluxImageBoundingBox[] => {
  const existing = regions.find(region => sameLabel(region.label, patch.label));
  if (existing) return regions.map(region => (region === existing ? { ...existing, ...patch, label: existing.label } : region));
  const { label, description, box } = patch;
  return description !== undefined && box ? [...regions, { label, description, box }] : regions;
};

const requireExisting = (host: CanvasAgentHost, label: string) => {
  const { regions } = host.getBoundingBoxes();
  const found = regions.find(region => sameLabel(region.label, cleanLabel(label)));
  if (!found) throw new AgentToolError('unknown_label', `There is no box called ${cleanLabel(label).slice(0, 64)}.`, { labels: regions.map(region => region.label) });
  return found.label;
};

type BoxEdit = Omit<Extract<CanvasEdit, { kind: 'boundingBoxes' }>, 'kind'>;

const commitBoxes = async (host: CanvasAgentHost, edit: BoxEdit, count: number) => {
  assertCanvasIdle(host);
  const editId = await host.applyCanvasEdit({ kind: 'boundingBoxes', ...edit });
  return { result: { changed: editId ? count : 0, ...describeBoxes(host.getBoundingBoxes()) }, ...canvasEditCard('boundingBoxes', editId, count) };
};

const saveBoxes = async (host: CanvasAgentHost, boxes: readonly BoxRequest[] | undefined) => {
  if (!boxes?.length) throw new AgentToolError('missing_boxes', 'save needs boxes: a list of { label, description, area }.');
  requireBoxesAvailable(host);
  const patches = boxes.map(toPatch);
  const update = (regions: readonly FluxImageBoundingBox[]) => patches.reduce(mergeBox, regions);
  const next = update(host.getBoundingBoxes().regions);
  const incomplete = patches.find(patch => !next.some(region => sameLabel(region.label, patch.label)));
  if (incomplete) throw new AgentToolError('incomplete_box', `Box ${incomplete.label} is new, so it needs both a description and an area.`);
  if (next.length > FLUX_IMAGE_MAX_BOUNDING_BOXES) throw new AgentToolError('too_many_boxes', `There can be at most ${FLUX_IMAGE_MAX_BOUNDING_BOXES} boxes.`);
  const labels = new Set(patches.map(patch => patch.label.toLowerCase()));
  return commitBoxes(host, { update }, labels.size);
};

const renameBox = async (host: CanvasAgentHost, labels: readonly string[] | undefined, newLabel: string | undefined) => {
  if (labels?.length !== 1 || !newLabel) throw new AgentToolError('missing_label', 'rename changes one box at a time: give labels with its current label, and newLabel.');
  requireBoxesAvailable(host);
  const from = requireExisting(host, labels[0]);
  const to = requireLabel(newLabel);
  if (host.getBoundingBoxes().regions.some(region => region.label !== from && sameLabel(region.label, to))) {
    throw new AgentToolError('label_in_use', `Another box is already called ${to}.`);
  }
  return commitBoxes(host, { update: regions => regions.map(region => (region.label === from ? { ...region, label: to } : region)), mentions: { from, to } }, 1);
};

const deleteBoxes = async (host: CanvasAgentHost, labels: readonly string[] | undefined) => {
  const { regions } = host.getBoundingBoxes();
  if (regions.length === 0) return { result: { changed: 0, boxes: [], message: 'There are no boxes.' } };
  const removed = new Set(labels?.length ? labels.map(label => requireExisting(host, label)) : regions.map(region => region.label));
  return commitBoxes(host, { update: current => current.filter(region => !removed.has(region.label)), mentions: { remove: [...removed] } }, removed.size);
};

export const boundingBoxesTool = defineTool({
  name: 'bounding_boxes',
  toolClass: 'free',
  description: `Place named boxes that say what to draw where in the next image, for image models that use them; list_models says which. "list" shows the boxes. "save" adds boxes or changes the ones whose label already exists: each has a label, a description of what appears there, and an area as fractions of the image (left and top 0 to 1 from its top-left corner, plus width and height); to change a box, give only what changes. "rename" changes one label to newLabel, in the prompt too. "delete" removes the boxes in labels, or all of them without labels. Choose such a model and the aspect ratio first, because the areas follow the image shape. Mention a box in the prompt as @label. At most ${FLUX_IMAGE_MAX_BOUNDING_BOXES} boxes. One undo reverts the whole call.`,
  parameters: Type.Object({
    action: Type.Union([Type.Literal('list'), Type.Literal('save'), Type.Literal('rename'), Type.Literal('delete')]),
    boxes: Type.Optional(Type.Array(Type.Object({
      label: Type.String({ maxLength: 65 }),
      description: Type.Optional(Type.String({ maxLength: 1000 })),
      area: Type.Optional(areaSchema),
    }), { maxItems: FLUX_IMAGE_MAX_BOUNDING_BOXES })),
    labels: Type.Optional(Type.Array(Type.String({ maxLength: 65 }), { maxItems: FLUX_IMAGE_MAX_BOUNDING_BOXES })),
    newLabel: Type.Optional(Type.String({ maxLength: 65 })),
  }),
  run: async ({ action, boxes, labels, newLabel }, { host }) => {
    if (action === 'save') return saveBoxes(host, boxes);
    if (action === 'rename') return renameBox(host, labels, newLabel);
    if (action === 'delete') return deleteBoxes(host, labels);
    return { result: describeBoxes(host.getBoundingBoxes()) };
  },
});

export const drawTools = [viewGridTool, drawStrokesTool, boundingBoxesTool];
