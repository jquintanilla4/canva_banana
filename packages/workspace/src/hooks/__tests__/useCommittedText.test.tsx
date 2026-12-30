import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEXT_COMMIT_DELAY_MS, useCommittedText } from '../useCommittedText';

const open = (initial = 'one') => {
  const commit = vi.fn();
  const hook = renderHook(() => {
    const [value, setValue] = useState(initial);
    const [, rerender] = useState(0);
    const draft = useCommittedText(value, text => {
      commit(text);
      setValue(text);
    });
    return { value, setValue, rerender, draft };
  });
  const type = (text: string) => act(() => hook.result.current.draft.setText(text));
  const wait = () => act(() => { vi.advanceTimersByTime(TEXT_COMMIT_DELAY_MS); });
  return { ...hook, commit, type, wait, current: () => hook.result.current };
};

describe('text that is saved shortly after typing', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('keeps what another change wrote while a draft was waiting', () => {
    const { current, commit, type, wait } = open();
    type('one, typed');
    act(() => current().setValue('from the assistant'));
    expect(current().draft.text).toBe('from the assistant');
    wait();
    act(() => current().draft.flush());
    expect(commit).not.toHaveBeenCalled();
    expect(current().value).toBe('from the assistant');
    type('from a person');
    wait();
    expect(current().value).toBe('from a person');
  });

  it('keeps what was typed when nothing else changed the text', () => {
    const { current, commit, type, wait } = open();
    type('two');
    act(() => current().rerender(1));
    expect(current().draft.text).toBe('two');
    wait();
    expect([current().value, commit.mock.calls]).toEqual(['two', [['two']]]);
  });

  it('does not take its own save for another change while typing goes on', () => {
    const { current, type, wait } = open();
    type('two');
    act(() => {
      current().draft.flush();
      current().draft.setText('two three');
    });
    expect([current().value, current().draft.text]).toEqual(['two', 'two three']);
    wait();
    expect(current().value).toBe('two three');
  });
});
