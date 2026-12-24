import { describe, expect, it } from 'vitest';
import { formatMessage, type Translate } from '../../../../localization/index.mjs';
import { scrubPromptBarControl, type PromptBarControl } from '../promptBarControls';

const t: Translate = (key, values) => formatMessage('en', key, values);
const scrub = (text: string) => text.replaceAll('Ark', 'Hidden');

const control: PromptBarControl = {
  kind: 'select', id: 'endpoint', value: 'a', ariaLabel: { key: 'ark.advanced' }, onChange: () => undefined, disabled: false,
  options: [{ value: 'a', label: 'Ark advanced', labelKey: 'ark.advanced' }, { value: 'b', label: 'Auto', labelKey: 'nodes.add.text' }],
};

describe('names in blind test controls', () => {
  it('hides a name inside a translated label and leaves other labels alone', () => {
    const scrubbed = scrubPromptBarControl(control, scrub, t);
    if (scrubbed.kind !== 'select') throw new Error('The control changed its kind');
    const [named, plain] = scrubbed.options;
    expect(named).toMatchObject({ value: 'a', label: t('ark.advanced').replace('Ark', 'Hidden') });
    expect(named.labelKey).toBeUndefined();
    expect(plain.labelKey).toBe('nodes.add.text');
    expect(String(scrubbed.ariaLabel)).not.toContain('Ark');
  });
});
