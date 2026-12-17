import { describe, expect, it, vi } from 'vitest';
import { formatMessage, localeOptions, type MessageKey } from '../../../../../localization/index.mjs';
import type { PromptBarSelectControl } from '../../../components/promptBarControls';
import { arrangeSettings, hasSectionTitle, type SettingSectionId } from '../settingRows';

const control = (id: string): PromptBarSelectControl => ({
  id, ariaLabel: id, value: 'a', disabled: false, options: [{ value: 'a', label: 'A long option name' }, { value: 'b', label: 'B' }], onChange: vi.fn(),
});
const titles = (...ids: string[]): Record<string, boolean> => Object.fromEntries(arrangeSettings(ids.map(control)).map(section => [section.id, hasSectionTitle(section)]));

const SECTION_TITLES = {
  output: 'nodes.section.output', quality: 'nodes.section.quality', edit: 'nodes.section.edit', motion: 'nodes.section.motion', more: 'nodes.section.more',
} as const satisfies Record<Exclude<SettingSectionId, 'setup'>, MessageKey>;

describe('section titles', () => {
  it('are left out above a single setting of the same name', () => {
    expect(titles('image-size', 'image-quality')).toEqual({ output: true, quality: false });
    expect(titles('image-quality', 'image-steps')).toEqual({ quality: true });
    expect(titles('image-steps')).toEqual({ quality: true });
  });

  it.each(localeOptions.map(({ id }) => id))('never repeat a lone setting in %s', locale => {
    const ids = [
      'variant', 'aspect-ratio', 'resolution', 'size', 'num-images', 'output-format', 'background', 'quality', 'reasoning', 'thinking', 'web-search',
      'steps', 'turbo', 'edit-precision', 'annotation-mode', 'context-window', 'camera-fixed', 'orientation', 'audio', 'music', 'advanced',
    ];
    ids.forEach(id => {
      const [section] = arrangeSettings([control(id)]);
      const labelKey = section.rows.flat()[0].labelKey;
      if (section.id === 'setup' || !labelKey || !hasSectionTitle(section)) return;
      expect(formatMessage(locale, SECTION_TITLES[section.id])).not.toBe(formatMessage(locale, labelKey));
    });
  });
});
