import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ChatTranscriptEntry } from '../../services/canvasAgent/transcriptTypes';
import { ChatAnnouncer, toSpokenText } from '../chat/ChatAnnouncer';

const said = (id: string, text: string): ChatTranscriptEntry => ({ kind: 'assistant', id, text });
const approval = (status: 'pending' | 'approved'): ChatTranscriptEntry => ({
  kind: 'approval', id: 'ask', toolCallId: 'call', requestId: 'request', status,
  summary: { tool: 'edit_image', toolClass: 'paid', modelLabel: 'Model A', inputIds: [], details: [] },
});
const heard = () => screen.getByRole('log').textContent;

afterEach(cleanup);

describe('ChatAnnouncer', () => {
  it('announces new replies, approvals and notices once', () => {
    const view = render(<ChatAnnouncer conversationId="one" entries={[said('old', 'Earlier')]} isActiveRunning />);
    expect(heard()).toBe('');
    const entries = [said('old', 'Earlier'), said('new', 'It is **done**.'), approval('pending')];
    view.rerender(<ChatAnnouncer conversationId="one" entries={entries} isActiveRunning />);
    expect(heard()).toBe('Assistant: It is done.Waiting for your approval: Edit image with Model A');
    view.rerender(<ChatAnnouncer conversationId="one" entries={[entries[0], entries[1], approval('approved'), { kind: 'notice', id: 'stop', tone: 'info', text: 'Stopped.' }]} isActiveRunning={false} />);
    expect(screen.getByRole('log').querySelectorAll('p')).toHaveLength(3);
  });

  it('stays quiet when an older chat is opened', () => {
    const view = render(<ChatAnnouncer conversationId="one" entries={[]} isActiveRunning />);
    view.rerender(<ChatAnnouncer conversationId="two" entries={[said('a', 'From before')]} isActiveRunning={false} />);
    expect(heard()).toBe('');
    view.rerender(<ChatAnnouncer conversationId="two" entries={[said('a', 'From before'), said('b', 'New')]} isActiveRunning />);
    expect(heard()).toBe('Assistant: New');
  });

  it('reads formatted text as plain words', () => {
    expect(toSpokenText('## Done\n- **Two** [pictures](https://x.test)\n\n| a | b |\n|---|---|\n| 1 | 2 |')).toBe('Done Two pictures a b 1 2');
    expect(toSpokenText('5 * 3 and snake_case')).toBe('5 * 3 and snake_case');
  });
});
