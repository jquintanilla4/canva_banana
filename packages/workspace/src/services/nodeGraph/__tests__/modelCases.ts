import type { GenerationTransferOptions } from '../../../utils/generationTransferSettings';
import { GROK_IMAGINE_IMAGE_MODEL_ID } from '../../grokImageConfig';
import { HAPPY_WAN_VIDEO_MODEL_ID, QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID, resolveHappyWanSettings } from '../../happyWanConfig';
import { IDEOGRAM_46_MODEL_ID } from '../../ideogram46Config';
import { KLING_V4_VIDEO_MODEL_ID } from '../../klingV4Config';
import { KLING_V45_VIDEO_MODEL_ID } from '../../klingV45Config';
import { MUSE_VIDEO_2_MODEL_ID } from '../../museVideo2Config';
import { KREA_3_MODEL_ID } from '../../krea3Config';
import {
  CRYSTAL_UPSCALER_MODEL_ID, FAL_SEEDANCE_25_VIDEO_MODEL_ID, FAL_SEEDANCE_2_VIDEO_MODEL_ID, FLUX_3_TEXT_TO_IMAGE_MODEL_ID, FLUX_3_VIDEO_MODEL_ID,
  GPT_IMAGE_25_MODEL_ID, GPT_IMAGE_26_MODEL_ID, GROK_IMAGINE_VIDEO_MODEL_ID, HEYGEN_V3_LIPSYNC_MODEL_ID, JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_2_VIDEO_MODEL_ID, KLING_O3_VIDEO_MODEL_ID, MINIMAX_H3_VIDEO_MODEL_ID, NANO_BANANA_21_EDIT_MODEL_ID, NANO_BANANA_PRO_EDIT_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID, SEEDVR_UPSCALER_MODEL_ID, SYNC_LIPSYNC_MODEL_ID, VEO_31_IMAGE_TO_VIDEO_MODEL_ID, WAN_ANIMATE_MODEL_ID, WAN_VISION_ENHANCER_MODEL_ID,
} from '../../modelConfig';
import { NANO_BANANA_3_MODEL_ID, resolveNanoBanana3Settings, type NanoBanana3Settings } from '../../nanoBanana3Config';
import { RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID } from '../../recraftConfig';
import { SEEDREAM_55_JIMENG_CANVAS_MODEL_ID, SEEDREAM_55_MODEL_ID, SEEDREAM_55_VOLCENGINE_MODEL_ID } from '../../seedream55Config';
import { TOKENHUB_GPT_IMAGE_25_MODEL_ID } from '../../tokenHubGptImage25Config';
import { TOKENHUB_NANO_BANANA_21_MODEL_ID } from '../../tokenHubNanoBananaConfig';

export type ModelCase = { name: string; modelId: string; options: GenerationTransferOptions; ports: string };

const modelCase = (name: string, modelId: string, ports: string, options: GenerationTransferOptions = {}): ModelCase => ({ name, modelId, options, ports });

const nanoBanana3 = (mode: NanoBanana3Settings['mode']): GenerationTransferOptions => ({ nanoBanana3: { ...resolveNanoBanana3Settings(undefined), mode } });
const happyWan = (action: 'generate' | 'edit' | 'extend'): GenerationTransferOptions => ({ happyWan: { ...resolveHappyWanSettings(undefined), action } });

export const IMAGE_CASES: readonly ModelCase[] = [
  modelCase('Crystal upscaler', CRYSTAL_UPSCALER_MODEL_ID, 'source!'),
  modelCase('SeedVR upscaler', SEEDVR_UPSCALER_MODEL_ID, 'source!'),
  modelCase('Flux 3', FLUX_3_TEXT_TO_IMAGE_MODEL_ID, 'prompt source references=image9'),
  modelCase('GPT Image 2.6', GPT_IMAGE_26_MODEL_ID, 'prompt source references=image15'),
  modelCase('GPT Image 2.5 standard', GPT_IMAGE_25_MODEL_ID, 'prompt source references=image15'),
  modelCase('TokenHub GPT Image 2.5', TOKENHUB_GPT_IMAGE_25_MODEL_ID, 'prompt source references=image15'),
  modelCase('Ideogram 4.6', IDEOGRAM_46_MODEL_ID, 'prompt source references=image4'),
  modelCase('Grok Imagine', GROK_IMAGINE_IMAGE_MODEL_ID, 'prompt source references=image4'),
  modelCase('Krea 3', KREA_3_MODEL_ID, 'prompt source references=image7'),
  modelCase('Nano Banana 2.1', NANO_BANANA_21_EDIT_MODEL_ID, 'prompt source references=image14'),
  modelCase('TokenHub Nano Banana 2.1', TOKENHUB_NANO_BANANA_21_MODEL_ID, 'prompt source references=image14'),
  modelCase('Nano Banana Pro', NANO_BANANA_PRO_EDIT_MODEL_ID, 'prompt source references=image14'),
  modelCase('Nano Banana 3 create', NANO_BANANA_3_MODEL_ID, 'prompt source references=image13 sourceVideo', nanoBanana3('create')),
  modelCase('Nano Banana 3 SVG', NANO_BANANA_3_MODEL_ID, 'prompt source references=image13', nanoBanana3('svg')),
  modelCase('Nano Banana 3 upsample', NANO_BANANA_3_MODEL_ID, 'source! references=image13', nanoBanana3('upsample')),
  modelCase('Nano Banana 3 segment', NANO_BANANA_3_MODEL_ID, 'prompt source!', nanoBanana3('segment')),
  modelCase('Nano Banana 3 layers', NANO_BANANA_3_MODEL_ID, 'prompt source!', nanoBanana3('layers')),
  modelCase('Nano Banana 3 perception', NANO_BANANA_3_MODEL_ID, 'prompt source!', nanoBanana3('perception')),
  modelCase('Recraft V4 Pro', RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID, 'prompt'),
  modelCase('Seedream 5.5', SEEDREAM_55_MODEL_ID, 'prompt source references=image9'),
  modelCase('Seedream 5.5 Volcengine', SEEDREAM_55_VOLCENGINE_MODEL_ID, 'prompt source references=image9'),
  modelCase('Seedream 5.5 Jimeng', SEEDREAM_55_JIMENG_CANVAS_MODEL_ID, 'prompt source references=image9'),
];

const seedance2Volcengine = (model: NonNullable<GenerationTransferOptions['seedance2VolcengineModel']>, limits: {
  reference: string; extend: string;
}): ModelCase[] => ([
  ['smart', 'prompt start end'],
  ['reference', `prompt references!=${limits.reference}`],
  ['edit', `prompt references!=${limits.reference}`],
  ['extend', `prompt references!=${limits.extend}`],
] as const).map(([variant, ports]) => modelCase(
  `Seedance 2 Volcengine ${model} ${variant}`, SEEDANCE_2_VIDEO_MODEL_ID, ports, { seedance2VolcengineModel: model, seedance2Variant: variant },
));

const SEEDANCE_20 = { reference: 'image9,video3,audio3', extend: 'video3' };
const SEEDANCE_25 = { reference: 'image30,video10,audio10', extend: 'image30,video10' };
const SEEDANCE_25_FLASH = { reference: 'image10,video5,audio5', extend: 'image10,video5' };

export const VIDEO_CASES: readonly ModelCase[] = [
  modelCase('Flux 3 smart', FLUX_3_VIDEO_MODEL_ID, 'prompt start', { flux3Variant: 'smart' }),
  modelCase('Flux 3 first and last', FLUX_3_VIDEO_MODEL_ID, 'prompt start! end!', { flux3Variant: 'first-last-frame' }),
  modelCase('Flux 3 keyframes', FLUX_3_VIDEO_MODEL_ID, 'prompt references!=image10', { flux3Variant: 'keyframes' }),
  modelCase('Flux 3 extend', FLUX_3_VIDEO_MODEL_ID, 'prompt sourceVideo!', { flux3Variant: 'extend' }),
  modelCase('Grok Imagine video', GROK_IMAGINE_VIDEO_MODEL_ID, 'prompt start sourceVideo'),
  modelCase('HeyGen lipsync', HEYGEN_V3_LIPSYNC_MODEL_ID, 'prompt sourceVideo! sourceAudio!'),
  modelCase('Sync lipsync', SYNC_LIPSYNC_MODEL_ID, 'prompt sourceVideo! sourceAudio!'),
  modelCase('Kling 4 generate', KLING_V4_VIDEO_MODEL_ID, 'prompt start end references=image10,video5', { klingV4Variant: 'generate' }),
  modelCase('Kling 4 edit', KLING_V4_VIDEO_MODEL_ID, 'prompt sourceVideo! references=image10', { klingV4Variant: 'edit', klingV4Duration: 'source' }),
  modelCase('Kling 4.5 Preview', KLING_V45_VIDEO_MODEL_ID, 'prompt start end'),
  ...[HAPPY_WAN_VIDEO_MODEL_ID, QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID].flatMap(modelId => (['generate', 'edit', 'extend'] as const).map(action => modelCase(
    `${modelId} ${action}`, modelId, 'prompt start end sourceVideo references=image50,video10,audio10', happyWan(action),
  ))),
  modelCase('MiniMax H3 standard', MINIMAX_H3_VIDEO_MODEL_ID, 'prompt start end', { miniMaxH3Variant: 'standard' }),
  modelCase('MiniMax H3 reference', MINIMAX_H3_VIDEO_MODEL_ID, 'prompt references!=image9,video3,audio3/12', { miniMaxH3Variant: 'reference' }),
  modelCase('Muse Video 2 generate', MUSE_VIDEO_2_MODEL_ID, 'prompt start references=image20,video5,audio5', { museVideo2Variant: 'generate' }),
  modelCase('Muse Video 2 continue', MUSE_VIDEO_2_MODEL_ID, 'prompt sourceVideo! references=image20,audio5', { museVideo2Variant: 'continue' }),
  ...(['standard', 'fast', 'mini', 'tokenhub20'] as const).flatMap(model => seedance2Volcengine(model, SEEDANCE_20)),
  ...(['seedance25', 'tokenhub25'] as const).flatMap(model => seedance2Volcengine(model, SEEDANCE_25)),
  ...seedance2Volcengine('seedance25Flash', SEEDANCE_25_FLASH),
  ...[FAL_SEEDANCE_2_VIDEO_MODEL_ID, JIMENG_SEEDANCE_2_VIDEO_MODEL_ID].flatMap(modelId => [
    modelCase(`${modelId} smart`, modelId, 'prompt start end', { seedance2Variant: 'smart' }),
    modelCase(`${modelId} reference`, modelId, 'prompt references!=image9,video3,audio3/12', { seedance2Variant: 'reference' }),
  ]),
  ...[FAL_SEEDANCE_25_VIDEO_MODEL_ID, JIMENG_SEEDANCE_25_VIDEO_MODEL_ID].flatMap(modelId => [
    modelCase(`${modelId} smart`, modelId, 'prompt start end', { seedance25Variant: 'smart' }),
    modelCase(`${modelId} reference`, modelId, 'prompt references!=image30,video10,audio10', { seedance25Variant: 'reference' }),
  ]),
  modelCase('Wan Vision Enhancer', WAN_VISION_ENHANCER_MODEL_ID, 'prompt sourceVideo!'),
];

export const RETIRED_VIDEO_CASES: readonly ModelCase[] = [
  modelCase('Wan Animate replace', WAN_ANIMATE_MODEL_ID, 'prompt start! sourceVideo!', { wanAnimateVariant: 'replace' }),
  modelCase('Wan Animate move', WAN_ANIMATE_MODEL_ID, 'prompt start! sourceVideo!', { wanAnimateVariant: 'move' }),
  modelCase('Veo 3.1 first and last', VEO_31_IMAGE_TO_VIDEO_MODEL_ID, 'prompt start! end', { veo31Variant: 'i2v-fflf' }),
  modelCase('Kling O3 reference', KLING_O3_VIDEO_MODEL_ID, 'prompt start! references=image4 elements=image4', { klingO3Variant: 'reference' }),
];
