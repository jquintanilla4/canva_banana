import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fauxAssistantMessage, fauxToolCall } from '@earendil-works/pi-ai';
import { PromptChatPanel } from '../PromptChatPanel';
import { agentScript, loadGroups, reply } from '../../test/scriptedAgentStream';
import { createFakeAgentHost } from '../../test/fakeAgentHost';

vi.mock('../../services/canvasAgent/defaultStream', async () => {
  const { agentScript: script } = await import('../../test/scriptedAgentStream');
  return { createDefaultCanvasAgentStreamFn: () => script.streamFn };
});

const csvService = vi.hoisted(() => ({
  previewFluxBatchCsv: vi.fn(async () => ({
    rowCount: 3,
    columns: [
      { name: 'title', count: 3, examples: [], missing: [] },
      { name: 'prompt', count: 2, examples: [{ row: 2, prompt: 'A red fox' }], missing: [3] },
    ],
  })),
  buildFluxBatchUpload: vi.fn(async () => new Blob(['rows'])),
  pickAgentCsv: vi.fn(),
}));
vi.mock('../../services/fluxBatchCsv', () => csvService);

const batchService = vi.hoisted(() => ({
  submitFluxBatch: vi.fn(async () => 'batch-1'),
  getFluxBatch: vi.fn(async () => ({ id: 'batch-1', total: 2, counts: { ready: 1, failed: 1 }, cancelRequested: false, offset: 0, limit: 1, rows: [] })),
  getFluxBatchRow: vi.fn(),
  cancelFluxBatch: vi.fn(),
  retryFluxBatchRow: vi.fn(),
  listFluxBatches: vi.fn(),
  readFluxBatchImage: vi.fn(),
}));
vi.mock('../../services/fluxBatchService', () => batchService);

const MESSAGE_LABEL = 'Message to the canvas assistant';

const renderPanel = (fake = createFakeAgentHost()) => {
  render(<PromptChatPanel isOpen isSuppressed={false} onToggle={() => {}} agentHost={fake.host} />);
  return fake;
};

describe('PromptChatPanel CSV batches', () => {
  beforeEach(() => {
    agentScript.reset();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('attaches a CSV, approves a batch, and shows its progress', async () => {
    agentScript.queue(
      loadGroups('csv'),
      fauxAssistantMessage([fauxToolCall('start_csv_batch', { column: 'prompt' }, { id: 'call-batch' })], { stopReason: 'toolUse' }),
      reply('The batch is running.'),
    );
    renderPanel();

    fireEvent.change(screen.getByTestId('chat-csv-input'), { target: { files: [new File(['x'], 'prompts.csv', { type: 'text/csv' })] } });
    expect(await screen.findByText('prompts.csv (3 rows)')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(MESSAGE_LABEL), { target: { value: 'Make an image for each prompt' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    const card = await screen.findByRole('region', { name: 'Generate from CSV' });
    expect(within(card).getByText('prompts.csv')).toBeTruthy();
    expect(within(card).getByText('prompt')).toBeTruthy();
    expect(within(card).getByText('2')).toBeTruthy();
    expect(batchService.submitFluxBatch).not.toHaveBeenCalled();
    fireEvent.click(within(card).getByRole('button', { name: 'Approve' }));

    expect(await screen.findByText('The batch is running.')).toBeTruthy();
    expect(batchService.submitFluxBatch).toHaveBeenCalledWith(expect.stringMatching(/^[0-9a-f-]{36}$/), expect.anything(), expect.anything());
    expect(await screen.findByText('1 of 2 ready')).toBeTruthy();
    expect(screen.getByText('1 need attention')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove attachment' }));
    expect(screen.queryByText('prompts.csv (3 rows)')).toBeNull();
  });

  it('hides CSV attachment where batches cannot run', () => {
    renderPanel(createFakeAgentHost({ batchCapabilities: { batches: false, pickCsv: false } }));
    expect(screen.queryByRole('button', { name: 'Attach a CSV' })).toBeNull();
  });
});
