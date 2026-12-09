import { describe, expect, it } from 'vitest';
import { fitTextWithinBox } from '../render/text';

const context = { font: '', measureText: (text: string) => ({ width: Array.from(text).length * 10 }) } as unknown as CanvasRenderingContext2D;

describe('fitTextWithinBox', () => {
  it('breaks Chinese and Japanese text without spaces across lines', () => {
    const fit = fitTextWithinBox(context, '她笑着说今天的天气真好我们去公园吧', 60, 1000, 14);
    expect(fit.lines.length).toBeGreaterThan(1);
    expect(fit.lines.every(line => Array.from(line).length <= 6)).toBe(true);
    expect(fit.lines.join('')).toBe('她笑着说今天的天气真好我们去公园吧');
  });

  it('still wraps spaced text on word boundaries', () => {
    expect(fitTextWithinBox(context, 'one two three', 80, 1000, 14).lines).toEqual(['one two', 'three']);
  });
});
