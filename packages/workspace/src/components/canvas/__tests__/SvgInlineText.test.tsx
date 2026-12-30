import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocaleProvider } from '../../../localization/LocaleProvider';
import { SvgInlineText } from '../SvgInlineText';

function setup() {
  const finish = vi.fn();
  function TestEditor() {
    const [value, setValue] = useState('Nightfall');
    return <LocaleProvider standalone hasDesktopBridge={false}>
      <SvgInlineText session={{ id: 2, original: 'Nightfall', style: {} }} value={value} onChange={setValue} onFinish={finish} />
    </LocaleProvider>;
  }
  render(<TestEditor />);
  const input = screen.getByRole('textbox', { name: 'Edit text on artwork' }) as HTMLInputElement;
  return { input, finish };
}

describe('inline SVG text editing', () => {
  afterEach(cleanup);

  it('starts with the full text selected for immediate typing', () => {
    const { input } = setup();
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, input.value.length]);
  });

  it.each(['Enter', 'blur'])('keeps the replacement on %s', action => {
    const { input, finish } = setup();
    fireEvent.change(input, { target: { value: 'Daylight' } });
    if (action === 'blur') fireEvent.blur(input);
    else expect(fireEvent.keyDown(input, { key: action })).toBe(false);
    expect(input.value).toBe('Daylight');
    expect(finish).toHaveBeenCalledOnce();
  });

  it('cancels only the current text change and prevents Escape from dismissing the editor', () => {
    const { input, finish } = setup();
    fireEvent.change(input, { target: { value: '' } });
    expect(fireEvent.keyDown(input, { key: 'Escape' })).toBe(false);
    expect(input.value).toBe('Nightfall');
    expect(finish).toHaveBeenCalledOnce();
  });

  it('leaves composition keys to the input method', () => {
    const { input, finish } = setup();
    fireEvent.change(input, { target: { value: '夕暮れ' } });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(input, { key: 'Escape', keyCode: 229 });
    expect(input.value).toBe('夕暮れ');
    expect(finish).not.toHaveBeenCalled();
  });
});
