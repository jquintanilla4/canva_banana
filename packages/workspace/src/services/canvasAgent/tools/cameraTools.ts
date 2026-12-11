import { Type } from 'typebox';
import {
  CAMERA_BODIES,
  EMPTY_CAMERA_SELECTION,
  FOCAL_LENGTHS,
  LENS_FAMILIES,
  sortFocalLengthIds,
  type CameraSettingsSelection,
} from '../../../utils/cameraSettings';
import type { CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';

const literals = <T extends string>(values: readonly T[]) => Type.Unsafe<T>(Type.Union(values.map(value => Type.Literal(value))));

const describeOptions = () => ({
  cameras: CAMERA_BODIES.map(({ id, label, description }) => ({ id, label, description })),
  lenses: LENS_FAMILIES.map(({ id, label, tag, description }) => ({ id, label, ...(tag ? { tag } : {}), description })),
  focalLengths: FOCAL_LENGTHS.map(({ id }) => id),
});

const describeCamera = (host: CanvasAgentHost) => {
  const camera = host.getCameraSettings();
  return { available: camera.available, selection: camera.selection, promptPrefix: camera.promptPrefix };
};

const sameSelection = (a: CameraSettingsSelection, b: CameraSettingsSelection) => (
  a.cameraId === b.cameraId && a.lensId === b.lensId && a.focalLengthIds.join(',') === b.focalLengthIds.join(',')
);

export const cameraSettingsTool = defineTool({
  name: 'camera_settings',
  toolClass: 'free',
  description: 'Read or change the camera settings, which add a camera, lens and focal length description to the front of the prompt on models that support them. Without arguments it reads the current settings and the options. Given fields replace the current ones; clear empties everything first. null removes the camera or lens.',
  parameters: Type.Object({
    cameraId: Type.Optional(Type.Union([literals(CAMERA_BODIES.map(option => option.id)), Type.Null()])),
    lensId: Type.Optional(Type.Union([literals(LENS_FAMILIES.map(option => option.id)), Type.Null()])),
    focalLengthIds: Type.Optional(Type.Array(literals(FOCAL_LENGTHS.map(option => option.id)), { maxItems: FOCAL_LENGTHS.length })),
    clear: Type.Optional(Type.Boolean()),
  }),
  run: async ({ cameraId, lensId, focalLengthIds, clear }, { host }) => {
    const reading = cameraId === undefined && lensId === undefined && focalLengthIds === undefined && !clear;
    if (reading) return { result: { ...describeCamera(host), options: describeOptions() } };
    const camera = host.getCameraSettings();
    if (!camera.available) throw new AgentToolError('camera_unavailable', 'The current model does not use camera settings. Switch to a model that does, then try again.');
    const base = clear ? EMPTY_CAMERA_SELECTION : camera.selection;
    const next: CameraSettingsSelection = {
      cameraId: cameraId === undefined ? base.cameraId : cameraId,
      lensId: lensId === undefined ? base.lensId : lensId,
      focalLengthIds: focalLengthIds === undefined ? [...base.focalLengthIds] : sortFocalLengthIds(focalLengthIds),
    };
    if (sameSelection(next, camera.selection)) return { result: { changed: false, ...describeCamera(host) } };
    host.setCameraSettings(next);
    await host.waitForRender();
    return { result: { changed: true, ...describeCamera(host) } };
  },
});
