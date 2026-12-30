import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fauxAssistantMessage, fauxToolCall, type TranscriptContext } from '@earendil-works/pi-ai';
import { PromptChatPanel } from '../PromptChatPanel';
import { agentScript, reply } from '../../test/scriptedAgentStream';
import { createFakeAgentHost, fakeCanvasItem } from '../../test/fakeAgentHost';
import { REMOVED_IMAGE_TEXT } from '../../services/canvasAgent/createCanvasAgent';

vi.mock('../../services/canvasAgent/defaultStream', async () => {
  const { agentScript: script } = await import('../../test/scriptedAgentStream');
  return { createDefaultCanvasAgentStreamFn: () => script.streamFn };
});

const viewCall = (id: string, ids: string[]) => fauxAssistantMessage(
  [fauxToolCall('view_items', { ids }, { id })],
  { stopReason: 'toolUse' },
);

type Part = { type: string; data?: string };
const imagesIn = (context: TranscriptContext | undefined) => (context?.messages ?? []).flatMap(message => (
  Array.isArray(message.content) ? (message.content as Part[]).filter(part => part.type === 'image').map(part => part.data) : []
));

describe('PromptChatPanel vision', () => {
  beforeEach(() => {
    agentScript.reset();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('sends only the latest pictures to the model and saves none of them', async () => {
    agentScript.queue(
      viewCall('call-a', ['a', 'b', 'c', 'd']),
      viewCall('call-b', ['e', 'a']),
      reply('The dog is in e.'),
    );
    const fake = createFakeAgentHost({ items: ['a', 'b', 'c', 'd', 'e'].map(id => fakeCanvasItem(id)) });
    render(<PromptChatPanel isOpen isSuppressed={false} onToggle={() => {}} agentHost={fake.host} />);

    fireEvent.change(screen.getByLabelText('Message to the canvas assistant'), { target: { value: 'Which one has a dog?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('The dog is in e.')).toBeTruthy();

    expect(imagesIn(agentScript.calls[1])).toEqual(['thumb-a', 'thumb-b', 'thumb-c', 'thumb-d']);
    expect(imagesIn(agentScript.calls[2])).toEqual(['thumb-a', 'thumb-b', 'thumb-e', 'thumb-a']);
    expect(JSON.stringify(agentScript.calls[2]?.messages)).toContain(REMOVED_IMAGE_TEXT);

    await waitFor(() => expect(Object.keys(window.localStorage).length).toBeGreaterThan(0));
    const saved = Object.keys(window.localStorage).map(key => window.localStorage.getItem(key)).join('\n');
    expect(saved).toContain('Which one has a dog?');
    expect(saved).not.toContain('thumb-');
  });
});
