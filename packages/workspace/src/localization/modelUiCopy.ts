import english from '../../../localization/en.json';
import type { MessageKey, Translate } from '../../../localization/index.mjs';

const messages = Object.entries(english) as [MessageKey, string][];
const modelCopy = new Map(messages.filter(([key, source]) => (
  /^(?:generation\.|model\.(?:access|label|option|hint|status)\.)/.test(key) && !source.includes('{')
)).map(([key, source]) => [source, key]));

const sharedModelCopy = new Map<string, MessageKey>([
  ['Auto', 'picker.auto'], ['Auto (default)', 'picker.autoDefault'], ['Adaptive', 'picker.adaptive'],
  ['Standard', 'picker.standard'], ['Source', 'picker.source'], ['Mute', 'picker.mute'], ['Keep Audio', 'picker.keepAudio'],
  ['On', 'common.on'], ['Off', 'common.off'], ['ON', 'common.on'], ['OFF', 'common.off'],
  ['Generate', 'prompt.generate'],
  [english['canvas.noRunData'], 'canvas.noRunData'],
  [english['ark.draftModeHelp'], 'ark.draftModeHelp'],
  [english['ark.draftResolutionHelp'], 'ark.draftResolutionHelp'],
  [english['nodes.tool.noAudio'], 'nodes.tool.noAudio'],
  [english['nodes.tool.encoderFailed'], 'nodes.tool.encoderFailed'],
  [english['nodes.stems.failed'], 'nodes.stems.failed'],
]);

const modelFields = messages.filter(([key]) => key.startsWith('model.field.')).sort((a, b) => b[1].length - a[1].length);
const controlActions = new Map<string, MessageKey>([
  ['Select', 'model.access.select'], ['Toggle', 'model.access.toggle'], ['Enable', 'model.access.enable'],
]);

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const statusTemplates = messages.filter(([key, source]) => key.startsWith('model.status.') && source.includes('{')).map(([key, source]) => {
  const segments = source.split(/\{(\w+)\}/g);
  const names = segments.filter((_segment, index) => index % 2 === 1);
  const pattern = segments.map((segment, index) => index % 2 === 0 ? escapeRegExp(segment)
    : /^(?:count|total|min|max|seconds|images|videos|audios)$/.test(segment) ? '(\\d+(?:\\.\\d+)?)' : '([^\\r\\n]+?)').join('');
  return { key, names, pattern: new RegExp(`^${pattern}$`) };
});

const translateModelControl = (source: string, t: Translate): string | undefined => {
  const boundary = source.indexOf(' ');
  const action = controlActions.get(source.slice(0, boundary));
  if (!action) return undefined;
  const subject = source.slice(boundary + 1);
  const field = modelFields.find(([, label]) => subject.endsWith(` ${label}`));
  if (!field) return undefined;
  const [fieldKey, fieldLabel] = field;
  return t(action, { model: subject.slice(0, -fieldLabel.length - 1), field: t(fieldKey) });
};

export const localizeModelText = (source: string, t: Translate): string => {
  const key = modelCopy.get(source) ?? sharedModelCopy.get(source);
  if (key) return t(key);

  const control = translateModelControl(source, t);
  if (control) return control;

  const preferredColor = source.match(/^Select Recraft preferred color (\d+)$/);
  if (preferredColor) return t('model.access.recraftColor', { count: preferredColor[1] });

  const keyframes = source.match(/^Keyframes (\d+)$/);
  if (keyframes) return t('model.label.keyframesCount', { count: keyframes[1] });

  const limits = source.match(/^(.+) supports ([\dKkp, and]+) and up to (\d+)s\.$/);
  if (limits) return t('model.hint.modelLimits', { model: limits[1], resolutions: limits[2], seconds: limits[3] });

  return source;
};

const STATIC_UPLOAD_LABEL_KEYS = new Map<string, MessageKey>([
  ['source image', 'model.uploadLabel.sourceImage'],
  ['source video', 'model.uploadLabel.sourceVideo'],
  ['source audio', 'model.uploadLabel.sourceAudio'],
  ['mask image', 'model.uploadLabel.maskImage'],
  ['annotation image', 'model.uploadLabel.annotationImage'],
  ['marked image', 'model.uploadLabel.markedImage'],
  ['image', 'model.uploadLabel.image'],
  ['video', 'model.uploadLabel.video'],
  ['Fal media', 'model.uploadLabel.media'],
]);

const localizeUploadLabel = (rawLabel: string, t: Translate): string => {
  const staticKey = STATIC_UPLOAD_LABEL_KEYS.get(rawLabel);
  if (staticKey) return t(staticKey);
  const referenceMatch = /(?:^|\s)reference (image|video|audio) (\d+)$/i.exec(rawLabel);
  if (referenceMatch) {
    const kind = referenceMatch[1].toLowerCase();
    const key: MessageKey = kind === 'image'
      ? 'model.uploadLabel.referenceImage'
      : kind === 'video'
        ? 'model.uploadLabel.referenceVideo'
        : 'model.uploadLabel.referenceAudio';
    return t(key, { count: referenceMatch[2] });
  }
  if (/(?:^|\s)(?:start(?:ing)?|first) (?:frame|image)$/i.test(rawLabel)) {
    return t('model.uploadLabel.startFrame');
  }
  if (/(?:^|\s)(?:end(?:ing)?|last) (?:frame|image)$/i.test(rawLabel)) {
    return t('model.uploadLabel.endFrame');
  }
  return rawLabel;
};

export const localizeModelStatus = (source: string, t: Translate): string => {
  const key = modelCopy.get(source) ?? sharedModelCopy.get(source);
  if (key) return t(key);

  for (const { key: templateKey, names, pattern } of statusTemplates) {
    const match = pattern.exec(source);
    if (match) {
      const values = Object.fromEntries(names.map((name, index) => [
        name,
        name === 'label' ? localizeUploadLabel(match[index + 1], t) : match[index + 1],
      ]));
      return t(templateKey, values);
    }
  }
  return source;
};

const orientations = new Map<string, MessageKey>([
  ['Square', 'model.option.square'], ['Portrait', 'model.option.portrait'],
  ['Landscape', 'model.option.landscape'], ['Cinematic', 'model.option.cinematic'],
]);

export const localizeModelOption = (source: string, t: Translate): string => {
  const translated = localizeModelText(source, t);
  if (translated !== source) return translated;

  const defaultSuffix = ' (default)';
  if (source.endsWith(defaultSuffix)) {
    return t('picker.defaultValue', { value: localizeModelOption(source.slice(0, -defaultSuffix.length), t) });
  }

  const duration = source.match(/^(\d+(?:\.\d+)?)\s*(s|ms)$/);
  if (duration) return duration[2] === 's'
    ? t('model.option.seconds', { seconds: duration[1] })
    : t('model.option.milliseconds', { milliseconds: duration[1] });

  const mediaDuration = source.match(/^(Image|Video) \((\d+)s\)$/);
  if (mediaDuration) return t(mediaDuration[1] === 'Image' ? 'model.option.imageTime' : 'model.option.videoTime', { seconds: mediaDuration[2] });

  const auto = source.match(/^Auto (\d+(?:\.\d+)?K)$/);
  if (auto) return t('model.option.automaticResolution', { resolution: auto[1] });

  return source.replace(/^(?:(2K|HD) )?(Square|Portrait|Landscape|Cinematic)\b/, (match, resolution: string | undefined, orientation: string) => {
    const key = orientations.get(orientation);
    if (!key) return match;
    return resolution ? `${resolution} ${t(key)}` : t(key);
  });
};
