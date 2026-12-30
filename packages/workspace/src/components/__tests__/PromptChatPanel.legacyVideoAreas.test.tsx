import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { localeOptions, formatMessage, type Translate } from '../../../../localization/index.mjs';
import { createFakeAgentHost } from '../../test/fakeAgentHost';
import { agentScript, reply } from '../../test/scriptedAgentStream';
import { getApprovalTitle, getToolLabel } from '../chat/agentToolLabels';
import { PromptChatPanel } from '../PromptChatPanel';

vi.mock('../../services/canvasAgent/defaultStream', async () => {
  const { agentScript: script } = await import('../../test/scriptedAgentStream');
  return { createDefaultCanvasAgentStreamFn: () => script.streamFn };
});

const tool = (id: string, name: string, extra: object = {}) => ({ kind: 'tool', id, turnId: 't1', name, args: '{}', status: 'done', result: '{"ok":true}', ...extra });
const ENTRIES = [
  { kind: 'user', id: 'u1', text: 'Make a prompt area for the fox' },
  tool('c1', 'load_tools', { args: '{"groups":["video_areas"]}' }),
  tool('c2', 'video_areas', { card: { kind: 'canvasEdit', action: 'videoArea', itemCount: 1, editId: 'edit-1' } }),
  tool('c3', 'video_bar', { card: { kind: 'canvasEdit', action: 'videoBar', itemCount: 1, editId: 'edit-2' } }),
  { kind: 'approval', id: 'a1', toolCallId: 'c4', requestId: 'r1', status: 'approved', summary: { tool: 'submit_video_bar', toolClass: 'paid', prompt: 'A fox runs', inputIds: [], details: [] } },
  tool('c4', 'submit_video_bar'),
  { kind: 'assistant', id: 'a2', text: 'The area is ready.', turnId: 't1' },
];

beforeEach(() => {
  agentScript.reset();
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

it('opens a stored chat that used video prompt areas, shows its steps and goes on with it', async () => {
  window.localStorage.setItem('prompt-chat-history-v1', JSON.stringify({ version: 2, folders: [], conversations: [{
    id: 'old', title: 'Fox area', model: 'google/gemini-3.5-flash', createdAt: 1, updatedAt: 1, messages: [{ role: 'user', content: 'Make a prompt area for the fox' }], entries: ENTRIES,
  }] }));
  agentScript.queue(reply('Areas were replaced by nodes.'));
  render(<PromptChatPanel isOpen isSuppressed={false} onToggle={() => {}} agentHost={createFakeAgentHost({}).host} />);
  fireEvent.click(screen.getByRole('button', { name: 'History' }));
  fireEvent.click(await screen.findByText('Fox area'));
  expect(screen.getByText('The area is ready.')).toBeTruthy();
  expect(screen.getByText('Changed a video prompt area')).toBeTruthy();
  expect(screen.getByText('Changed a video prompt bar')).toBeTruthy();
  expect(document.body.textContent).toContain('Worked with a video prompt area');
  expect(document.body.textContent).not.toMatch(/video_areas|video_bar/);

  fireEvent.change(screen.getByLabelText('Message to the canvas assistant'), { target: { value: 'Make another area' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(await screen.findByText('Areas were replaced by nodes.')).toBeTruthy();
  const { toolsAdded, content } = agentScript.calls[0].messages.find(({ role }) => role === 'system') as unknown as { toolsAdded: { name: string }[]; content: unknown };
  expect(toolsAdded.map(({ name }) => name)).toContain('inspect_canvas');
  expect(JSON.stringify(toolsAdded)).not.toMatch(/video_(areas|bar)|prompt area/);
  expect(JSON.stringify(content)).toMatch(/areas were replaced by nodes/);
});

it.each(localeOptions.map(({ id }) => id))('names old area tools in %s', locale => {
  const t: Translate = (key, values) => formatMessage(locale, key, values);
  const label = t('agent.tool.promptArea');
  ['video_areas', 'video_bar', 'submit_video_bar', 'remove_video_bar'].forEach(name => {
    expect([getToolLabel(name, t), getToolLabel(name, t, 'running'), getToolLabel(name, t, 'error'), getApprovalTitle(name, t)]).toEqual([label, label, label, label]);
  });
});
