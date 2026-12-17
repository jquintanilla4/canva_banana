import type { MessageKey } from '../../../../localization/index.mjs';
import type { PromptBarControl, PromptBarSelectControl } from '../../components/promptBarControls';

export type SettingSectionId = 'setup' | 'output' | 'quality' | 'edit' | 'motion' | 'more';
type SettingForm = 'menu' | 'slider' | 'stepper' | 'switch' | 'custom';
export type SettingItem = { control: PromptBarControl; labelKey?: MessageKey; form: SettingForm };
export type SettingSection = { id: SettingSectionId; rows: SettingItem[][] };

type SettingSpec = { matches: RegExp; labelKey: MessageKey; section: SettingSectionId; form?: 'slider' | 'stepper' };

const SECTION_ORDER: readonly SettingSectionId[] = ['setup', 'output', 'quality', 'edit', 'motion', 'more'];

const SETTINGS: readonly SettingSpec[] = [
  { matches: /volcengine-model/, labelKey: 'nodes.setting.version', section: 'setup' },
  { matches: /variant/, labelKey: 'model.label.variant', section: 'setup' },
  { matches: /nano-banana-3-mode/, labelKey: 'model.label.nb3Mode', section: 'setup' },
  { matches: /jimeng-channel/, labelKey: 'model.label.channel', section: 'setup' },
  { matches: /perception-task/, labelKey: 'model.label.nb3Task', section: 'setup' },
  { matches: /aspect-ratio/, labelKey: 'nodes.setting.ratio', section: 'output' },
  { matches: /frame-duration/, labelKey: 'model.label.frameDuration', section: 'output' },
  { matches: /kling-v3.*-multi/, labelKey: 'nodes.setting.twoShots', section: 'output' },
  { matches: /shot-?(1|one)/, labelKey: 'nodes.setting.firstShot', section: 'output', form: 'slider' },
  { matches: /shot-?(2|two)/, labelKey: 'nodes.setting.secondShot', section: 'output', form: 'slider' },
  { matches: /dynamic-duration/, labelKey: 'nodes.setting.length', section: 'motion' },
  { matches: /duration/, labelKey: 'model.label.duration', section: 'output', form: 'slider' },
  { matches: /resolution/, labelKey: 'model.label.resolution', section: 'output' },
  { matches: /size/, labelKey: 'model.label.size', section: 'output' },
  { matches: /num-images/, labelKey: 'model.label.images', section: 'output', form: 'stepper' },
  { matches: /num-layers/, labelKey: 'model.label.nb3Layers', section: 'output', form: 'stepper' },
  { matches: /frames-select/, labelKey: 'model.label.frames', section: 'output', form: 'stepper' },
  { matches: /scale-factor/, labelKey: 'nodes.setting.scale', section: 'output', form: 'slider' },
  { matches: /noise-scale/, labelKey: 'nodes.setting.noise', section: 'output', form: 'slider' },
  { matches: /creativity/, labelKey: 'nodes.setting.creativity', section: 'output', form: 'slider' },
  { matches: /output-format|format-select/, labelKey: 'model.label.format', section: 'output' },
  { matches: /background-color/, labelKey: 'nodes.setting.backgroundColor', section: 'output' },
  { matches: /add-color/, labelKey: 'nodes.setting.colors', section: 'output' },
  { matches: /background/, labelKey: 'model.label.background', section: 'output' },
  { matches: /svg/, labelKey: 'nodes.setting.svg', section: 'output' },
  { matches: /segment-placement/, labelKey: 'model.label.nb3Placement', section: 'output' },
  { matches: /draft/, labelKey: 'model.label.draft', section: 'quality' },
  { matches: /quality/, labelKey: 'model.label.quality', section: 'quality' },
  { matches: /reasoning/, labelKey: 'model.label.reasoning', section: 'quality' },
  { matches: /thinking/, labelKey: 'model.label.thinking', section: 'quality' },
  { matches: /web-search/, labelKey: 'model.label.webSearch', section: 'quality' },
  { matches: /prompt-expansion/, labelKey: 'nodes.setting.promptExpansion', section: 'quality' },
  { matches: /safety-checker/, labelKey: 'model.label.safetyChecker', section: 'quality' },
  { matches: /steps/, labelKey: 'model.label.steps', section: 'quality', form: 'slider' },
  { matches: /shift/, labelKey: 'model.label.shift', section: 'quality', form: 'slider' },
  { matches: /turbo/, labelKey: 'model.label.turbo', section: 'quality' },
  { matches: /-cfg/, labelKey: 'nodes.setting.promptStrength', section: 'quality', form: 'slider' },
  { matches: /passthrough/, labelKey: 'model.label.imagePassthrough', section: 'edit' },
  { matches: /edit-precision/, labelKey: 'model.label.precision', section: 'edit' },
  { matches: /annotation-mode/, labelKey: 'nodes.setting.brush', section: 'edit' },
  { matches: /context-window-box|context-box|context-region/, labelKey: 'nodes.setting.contextArea', section: 'edit' },
  { matches: /context-window/, labelKey: 'nodes.setting.context', section: 'edit' },
  { matches: /keyframes/, labelKey: 'nodes.setting.keyframes', section: 'motion' },
  { matches: /camera-fixed/, labelKey: 'nodes.setting.lockCamera', section: 'motion' },
  { matches: /orientation/, labelKey: 'model.label.orientation', section: 'motion' },
  { matches: /keep-(audio|sound)/, labelKey: 'nodes.setting.keepSound', section: 'motion' },
  { matches: /audio|sound/, labelKey: 'nodes.setting.generateAudio', section: 'motion' },
  { matches: /sync-mode/, labelKey: 'model.label.sync', section: 'motion' },
  { matches: /caption/, labelKey: 'model.label.captions', section: 'motion' },
  { matches: /music/, labelKey: 'model.label.music', section: 'motion' },
  { matches: /speech/, labelKey: 'model.label.speech', section: 'motion' },
  { matches: /ark-settings|advanced/, labelKey: 'model.label.nb3Advanced', section: 'more' },
];

const REPEATED_TITLES: Partial<Record<SettingSectionId, MessageKey>> = { quality: 'model.label.quality' };

export const hasSectionTitle = ({ id, rows }: SettingSection): boolean => {
  if (id === 'setup') return false;
  const [only, ...others] = rows.flat();
  return others.length > 0 || only?.labelKey === undefined || only.labelKey !== REPEATED_TITLES[id];
};

const SWITCH_WORDS: ReadonlySet<string> = new Set(['on/off', 'off/on', 'no/yes', 'yes/no']);
const ON_WORDS: ReadonlySet<string> = new Set(['on', 'yes']);
const MEASURE = /^(\d+(?:\.\d+)?)\s*(?:s|x)?$/i;
const SHORT_VALUE_LENGTH = 9;
const MIN_SLIDER_STOPS = 3;

const findSpec = (controlId: string): SettingSpec | undefined => SETTINGS.find(({ matches }) => matches.test(controlId));

export const isSelectControl = (control: PromptBarControl): control is PromptBarSelectControl => (
  control.kind === undefined || control.kind === 'select'
);

export const trimDefaultNote = (label: string): string => label.replace(/\s*\(default\)$/i, '');

const isOnOption = ({ label }: { label: string }): boolean => ON_WORDS.has(label.trim().toLowerCase());

export const getSwitchValues = ({ options }: PromptBarSelectControl): { on: string; off: string } | null => {
  if (options.length !== 2 || options.some(({ disabled }) => disabled)) return null;
  if (!SWITCH_WORDS.has(options.map(({ label }) => label.trim().toLowerCase()).join('/'))) return null;
  const on = options.find(isOnOption);
  const off = options.find(option => !isOnOption(option));
  return on && off ? { on: on.value, off: off.value } : null;
};

const isRange = ({ options, value }: PromptBarSelectControl): boolean => {
  const measured = options.filter(({ label }) => MEASURE.test(trimDefaultNote(label)));
  const amounts = measured.map(({ label }) => Number(MEASURE.exec(trimDefaultNote(label))?.[1]));
  return measured.length >= MIN_SLIDER_STOPS
    && options.length - measured.length <= 1
    && (options.length === measured.length || !measured.includes(options[0]))
    && options.every(({ disabled }) => !disabled)
    && options.some(option => option.value === value)
    && amounts.every((amount, index) => index === 0 || amount > amounts[index - 1]);
};

const getForm = (control: PromptBarControl, spec: SettingSpec | undefined): SettingForm => {
  if (!isSelectControl(control)) return 'custom';
  if (getSwitchValues(control)) return 'switch';
  return spec?.form && isRange(control) ? spec.form : 'menu';
};

const isShort = ({ control, form }: SettingItem): boolean => (
  form === 'stepper' || (
    form === 'menu' && isSelectControl(control)
    && control.options.every(({ value, label }) => value === 'placeholder' || trimDefaultNote(label).length <= SHORT_VALUE_LENGTH)
  )
);

const buildRows = (items: readonly SettingItem[]): SettingItem[][] => {
  const short = items.filter(isShort);
  const pairs = Array.from({ length: Math.ceil(short.length / 2) }, (_, index) => short.slice(index * 2, index * 2 + 2));
  return [...pairs, ...items.filter(item => !isShort(item)).map(item => [item])];
};

export const arrangeSettings = (controls: readonly PromptBarControl[]): SettingSection[] => {
  const sections = new Map<SettingSectionId, SettingItem[]>();
  controls.forEach(control => {
    const spec = findSpec(control.id);
    const section = spec?.section ?? 'more';
    sections.set(section, [...(sections.get(section) ?? []), { control, labelKey: spec?.labelKey, form: getForm(control, spec) }]);
  });
  return SECTION_ORDER.flatMap(id => {
    const items = sections.get(id);
    return items ? [{ id, rows: buildRows(items) }] : [];
  });
};
