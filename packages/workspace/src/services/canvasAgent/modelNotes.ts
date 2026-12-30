import { FLUX_3_VIDEO_MODEL_ID } from '../modelConfig';
import { FLUX_3_TEXT_TO_IMAGE_MODEL_ID } from '../flux3ImageConfig';
import { IDEOGRAM_46_MODEL_ID } from '../ideogram46Config';
import { KLING_V45_VIDEO_MODEL_ID } from '../klingV45Config';
import { MUSE_VIDEO_2_MODEL_ID } from '../museVideo2Config';
import { NANO_BANANA_3_MODEL_ID } from '../nanoBanana3Config';
import { RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID } from '../recraftConfig';
import type { CanvasAgentHost } from './types';

const MODEL_NOTES: ReadonlyMap<string, string> = new Map([
  [RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID, 'When the user names colours, pass them as settings too, not only in the prompt: recraft-colors takes up to 5 hex colours ("#c0392b, #d4af37") and recraft-background-color-picker takes one.'],
  [FLUX_3_TEXT_TO_IMAGE_MODEL_ID, 'When the user says where things should be in the image, place them with bounding_boxes (load_tools group draw) before generating, and mention each box in the prompt as @label. Choose this model and the aspect ratio first.'],
  [FLUX_3_VIDEO_MODEL_ID, 'For keyframes, call generate_video with the pictures in order as referenceIds and no firstFrameId. When the user gives times, pass settings flux3-keyframes-button-1, flux3-keyframes-button-2 and so on, each with its seconds ("2"); otherwise they are spread evenly.'],
  [IDEOGRAM_46_MODEL_ID, 'For edits, fal-ideogram-46-annotation-mode-select chooses whether painted strokes act as an inpainting mask (mask) or visual reference (reference). With fal-ideogram-46-edit-precision-select set to high, fal-ideogram-46-context-window-select supports none, auto (around a painted mask), or box; when set to box, set fal-ideogram-46-context-window-box to "xMin, yMin, xMax, yMax" in source pixels.'],
  [NANO_BANANA_3_MODEL_ID, 'Use fal-nano-banana-3-mode-select to switch between create (text-to-image, image edit with fal-nano-banana-3-annotation-mode-select mask/reference, or video-to-image when a video is selected or fal-nano-banana-3-video-url is set), upsample (2K/4K/8K, run via upscale_image, small images need 2K before 8K), segment, layers, and perception. Use edit_image for these last three. For segment, describe the cutout or list up to 10 objects, one per prompt line. For layers, give one instruction with fal-nano-banana-3-num-layers-select or list 3–6 layers in the prompt, one per line, background first. For perception use fal-nano-banana-3-perception-task-select. For instance_segmentation put the category on line one and any notes below it. For editable layered SVG, set fal-nano-banana-3-mode-select to create and fal-nano-banana-3-svg-select to on in generate_image or edit_image (still references only, optional fal-nano-banana-3-system-prompt). Set the SVG picker to off for raster images.'],
  [KLING_V45_VIDEO_MODEL_ID, 'Set kling-v45-resolution-select to 480p for Draft Mode (cheaper preview that can later be finalized to 1080p via render_seedance_draft with resolution "1080p") or 1080p for a direct final render. kling-v45-duration-select supports auto or 3–45s. Accepts text only, a start frame (firstFrameId), an end frame (lastFrameId), or both (prompt is optional when a frame is given); refer to start as @image_1 and end as @image_2. Aspect ratio follows the start or end frame when provided.'],
  [MUSE_VIDEO_2_MODEL_ID, 'Use muse-video-2-variant-select to choose generate (text-to-video, single start-frame image-to-video, reference-to-video with up to 20 images and 5 audio clips, or video-to-video with 1–5 videos plus optional image/audio references) or continue (extends a source video of at least 4s from its last frame with optional image/audio references). muse-video-2-duration-select supports 4–30s, muse-video-2-resolution-select is 720p, and muse-video-2-aspect-ratio-select supports auto or explicit ratios. Reference inputs in the prompt as @Image1, @Video1, and @Audio1.'],
]);

export const describeModelNote = (host: CanvasAgentHost, modelId: string): { note?: string } => {
  const note = host.modelNamesHidden() ? undefined : MODEL_NOTES.get(modelId);
  return note ? { note } : {};
};

const NODE_MODEL_NOTES: ReadonlyMap<string, string> = new Map([
  [RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID, 'When the user names colours, pass them as settings too, not only in the prompt: recraft-colors takes up to 5 hex colours ("#c0392b, #d4af37") and recraft-background-color-picker takes one.'],
  [FLUX_3_VIDEO_MODEL_ID, 'For keyframes, set flux3-variant-select to keyframes and wire the images into references in order. Each wired image then has its own time in seconds: flux3-keyframes-button-1, flux3-keyframes-button-2 and so on.'],
  [NANO_BANANA_3_MODEL_ID, 'fal-nano-banana-3-mode-select picks what this node does: create (from text, or an edit when an image is wired into source), upsample, segment, layers or perception. All but create need an image in source. For segment, name up to 10 objects, one per prompt line. For layers, set fal-nano-banana-3-num-layers-select or list 3 to 6 layers in the prompt, one per line, background first. Changing the mode changes the other settings, so read the node again afterwards.'],
  [KLING_V45_VIDEO_MODEL_ID, 'kling-v45-resolution-select chooses 1080p (final) or 480p (Draft Mode, convertible to 1080p later via render_seedance_draft). kling-v45-duration-select supports auto or 3 to 45 seconds. Wire a start image, an end image, both, or neither; mention start as @image_1 and end as @image_2.'],
  [MUSE_VIDEO_2_MODEL_ID, 'muse-video-2-variant-select chooses generate (text, start image, or references with up to 20 images, 5 videos, and 5 audio clips) or continue (requires a sourceVideo of at least 4s plus optional image/audio references). muse-video-2-duration-select supports 4 to 30 seconds, muse-video-2-resolution-select is 720p, and muse-video-2-aspect-ratio-select supports auto or explicit ratios. Mention inputs as @Image1, @Video1, and @Audio1.'],
]);

export const describeNodeModelNote = (host: CanvasAgentHost, modelId: string): { note?: string } => {
  const note = host.modelNamesHidden() ? undefined : NODE_MODEL_NOTES.get(modelId);
  return note ? { note } : {};
};
