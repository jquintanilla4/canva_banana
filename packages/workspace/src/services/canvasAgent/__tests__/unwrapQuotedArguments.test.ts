import { describe, expect, it } from 'vitest';
import { unwrapQuotedArguments } from '../tools/unwrapQuotedArguments';

describe('unwrapQuotedArguments', () => {
  it('removes quotes a model put around ids, names and choices, at any depth', () => {
    expect(unwrapQuotedArguments({ action: '"group"', nodeIds: ['"a"', 'b'], title: '"Fox"', settings: [{ control: '"scale"', value: '2' }] }))
      .toEqual({ action: 'group', nodeIds: ['a', 'b'], title: 'Fox', settings: [{ control: 'scale', value: '2' }] });
  });

  it('leaves free text and everything else as it was written', () => {
    const given = { prompt: '"Hello"', text: '"Hi"', instruction: '"Say it"', title: 'The "big" one', name: '""', count: 3, camera: null, all: true };
    expect(unwrapQuotedArguments(given)).toEqual(given);
  });
});
