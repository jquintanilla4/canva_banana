import { replaceFluxImageBoxMentions } from '../flux3ImageConfig';
import { resolveFlux3ImageRunSettings, type Flux3ImageRunSettings } from '../flux3ImageRunSettings';
import type { ImageRunKind } from '../imageRunSettings';
import type { GenerateImageOptions } from './types';

type Flux3ImageOptions<Kind extends ImageRunKind> = Pick<GenerateImageOptions,
  'flux3ImageAspectRatio' | 'flux3ImageResolution' | 'flux2MaxImageSize' | 'fluxImageBoundingBoxes'> & {
  flux3ImageRunSettings?: Flux3ImageRunSettings<NoInfer<Kind>>;
};

export const resolveFlux3ImageSettingsForRequest = <Kind extends ImageRunKind>(
  kind: Kind,
  options: Flux3ImageOptions<Kind>,
): Flux3ImageRunSettings<Kind> => options.flux3ImageRunSettings ?? resolveFlux3ImageRunSettings({ kind, ...options });

export const serializeFlux3ImageInput = (prompt: string, settings: Flux3ImageRunSettings) => ({
  prompt: settings.boundingBoxes.reduce((value, entry) => replaceFluxImageBoxMentions(value, entry.label, `<${entry.label}>`), prompt),
  aspect_ratio: settings.kind === 'text_to_image' && settings.boundingBoxes.length && settings.aspectRatio === 'auto'
    ? '1:1' : settings.aspectRatio,
  resolution: settings.resolution,
  safety_tolerance: 4,
  output_format: 'png',
  sync_mode: false,
  ...(settings.boundingBoxes.length ? { bounding_boxes: settings.boundingBoxes.map(({ label, description, box }) => ({
    label, description, box: { x_min: box.xMin, y_min: box.yMin, x_max: box.xMax, y_max: box.yMax },
  })) } : {}),
});
