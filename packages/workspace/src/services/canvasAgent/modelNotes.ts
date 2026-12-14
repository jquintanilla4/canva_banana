import { FLUX_3_VIDEO_MODEL_ID } from '../modelConfig';
import { FLUX_3_TEXT_TO_IMAGE_MODEL_ID } from '../flux3ImageConfig';
import { IDEOGRAM_46_MODEL_ID } from '../ideogram46Config';
import { NANO_BANANA_3_MODEL_ID } from '../nanoBanana3Config';
import { RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID } from '../recraftConfig';
import type { CanvasAgentHost } from './types';

const MODEL_NOTES: ReadonlyMap<string, string> = new Map([
  [RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID, 'When the user names colours, pass them as settings too, not only in the prompt: recraft-colors takes up to 5 hex colours ("#c0392b, #d4af37") and recraft-background-color-picker takes one.'],
  [FLUX_3_TEXT_TO_IMAGE_MODEL_ID, 'When the user says where things should be in the image, place them with bounding_boxes (load_tools group draw) before generating, and mention each box in the prompt as @label. Choose this model and the aspect ratio first.'],
  [FLUX_3_VIDEO_MODEL_ID, 'For keyframes, call generate_video with the pictures in order as referenceIds and no firstFrameId. When the user gives times, pass settings flux3-keyframes-button-1, flux3-keyframes-button-2 and so on, each with its seconds ("2"); otherwise they are spread evenly.'],
  [IDEOGRAM_46_MODEL_ID, 'For edits, fal-ideogram-46-annotation-mode-select chooses whether painted strokes act as an inpainting mask (mask) or visual reference (reference). With fal-ideogram-46-edit-precision-select set to high, fal-ideogram-46-context-window-select supports none, auto (around a painted mask), or box; when set to box, set fal-ideogram-46-context-window-box to "xMin, yMin, xMax, yMax" in source pixels.'],
  [NANO_BANANA_3_MODEL_ID, 'Use fal-nano-banana-3-mode-select to switch between create (text-to-image, image edit with fal-nano-banana-3-annotation-mode-select mask/reference, or video-to-image when a video is selected or fal-nano-banana-3-video-url is set), svg (editable layered SVG, pass mode svg explicitly to generate_image or edit_image with still references, optional fal-nano-banana-3-system-prompt), upsample (2K/4K/8K, run via upscale_image, small images need 2K before 8K), segment (cutouts via prompt, drawn marks, or fal-nano-banana-3-segment-objects, run via edit_image), layers (3–6 aligned PNG layers via fal-nano-banana-3-num-layers-select or fal-nano-banana-3-layer-descriptions, run via edit_image), and perception (fal-nano-banana-3-perception-task-select and fal-nano-banana-3-perception-target, run via edit_image).'],
]);

export const describeModelNote = (host: CanvasAgentHost, modelId: string): { note?: string } => {
  const note = host.modelNamesHidden() ? undefined : MODEL_NOTES.get(modelId);
  return note ? { note } : {};
};
