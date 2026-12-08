import type { Flux3ImageAspectRatio, Flux3ImageResolution, FluxImageBoundingBox, GenerationFalOptions } from '../types';
import { FLUX_3_TEXT_TO_IMAGE_MODEL_ID, FLUX_3_EDIT_IMAGE_MODEL_ID, normalizeFluxImageBoundingBoxes, resolveFlux3ImageSettings } from './flux3ImageConfig';
import type { ImageRunKind, ImageRunSettings } from './imageRunSettings';

const ENDPOINTS = { text_to_image: FLUX_3_TEXT_TO_IMAGE_MODEL_ID, image_edit: FLUX_3_EDIT_IMAGE_MODEL_ID } as const;

interface Flux3ImageSettingsForKind<Kind extends ImageRunKind> extends ImageRunSettings<Kind> {
  readonly endpoint: typeof ENDPOINTS[Kind];
  readonly aspectRatio: Flux3ImageAspectRatio;
  readonly resolution: Flux3ImageResolution;
  readonly boundingBoxes: readonly FluxImageBoundingBox[];
  readonly numImages: 1;
}

type Flux3ImageSettingsByKind = { [Kind in ImageRunKind]: Flux3ImageSettingsForKind<Kind> };

export type Flux3ImageRunSettings<Kind extends ImageRunKind = ImageRunKind> = Flux3ImageSettingsByKind[Kind];

export interface Flux3ImageRunSettingsInput<Kind extends ImageRunKind = ImageRunKind> {
  kind: Kind;
  flux3ImageAspectRatio?: unknown;
  flux3ImageResolution?: unknown;
  flux2MaxImageSize?: unknown;
  fluxImageBoundingBoxes?: unknown;
}

export const resolveFlux3ImageRunSettings = <Kind extends ImageRunKind>(
  input: Flux3ImageRunSettingsInput<Kind>,
): Flux3ImageRunSettings<Kind> => {
  const settings = resolveFlux3ImageSettings(input);
  const common = {
    aspectRatio: settings.flux3ImageAspectRatio,
    resolution: settings.flux3ImageResolution,
    boundingBoxes: normalizeFluxImageBoundingBoxes(input.fluxImageBoundingBoxes),
    numImages: 1,
  } as const;
  const settingsByKind: Flux3ImageSettingsByKind = {
    text_to_image: { ...common, kind: 'text_to_image', endpoint: ENDPOINTS.text_to_image },
    image_edit: { ...common, kind: 'image_edit', endpoint: ENDPOINTS.image_edit },
  };
  return settingsByKind[input.kind];
};

export const serializeFlux3ImageGenerationOptions = (settings: Flux3ImageRunSettings): GenerationFalOptions => ({
  flux3ImageAspectRatio: settings.aspectRatio,
  flux3ImageResolution: settings.resolution,
  fluxImageBoundingBoxes: settings.boundingBoxes,
  numImages: settings.numImages,
});
