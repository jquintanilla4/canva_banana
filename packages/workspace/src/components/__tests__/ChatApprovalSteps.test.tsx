import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LocaleProvider } from '../../localization/LocaleProvider';
import type { ApprovalEntry } from '../../services/canvasAgent/transcriptTypes';
import { ChatApprovalCard } from '../chat/ChatApprovalCard';

afterEach(cleanup);

const STEP_COUNT = 12;
const entry: ApprovalEntry = {
  kind: 'approval', id: 'approval', toolCallId: 'call', requestId: 'request', status: 'pending',
  summary: {
    tool: 'run_node', toolClass: 'paid', inputIds: [], details: [], outputCount: STEP_COUNT,
    steps: Array.from({ length: STEP_COUNT }, (_, index) => ({
      name: `Step name ${index + 1}`, modelLabel: 'Model', details: ['Scale: 2×'], inputIds: [], fromSteps: index > 0 ? [index] : [],
      ...(index === 0 ? { prompt: 'A red fox' } : {}),
    })),
    blocked: [{ name: 'Remove background', reason: 'Connect an image.' }],
  },
};

const show = (shown: ApprovalEntry) => {
  const decide = vi.fn(() => true);
  render(<LocaleProvider standalone hasDesktopBridge={false}><ChatApprovalCard entry={shown} actions={{ decide, getPreview: () => null }} /></LocaleProvider>);
  return decide;
};

it('lists every step that will run, what each one uses, and what cannot run', () => {
  const decide = show(entry);
  expect(screen.getByRole('heading', { name: 'Run 12 steps' })).toBeTruthy();
  const rows = within(screen.getByRole('list')).getAllByRole('listitem');
  expect(rows).toHaveLength(STEP_COUNT);
  expect(rows[0].textContent).toContain('A red fox');
  expect(rows[11].textContent).toContain('Result of step 11');
  expect(screen.getByText(/Every step uses a paid service/)).toBeTruthy();
  expect(screen.getByText('Cannot run: 1')).toBeTruthy();
  expect(screen.getByText('Connect an image.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
  expect(decide).toHaveBeenCalledExactlyOnceWith('request', 'denied');
});

it('keeps the number of steps in the line left after the decision', () => {
  show({ ...entry, status: 'approved', auto: true });
  expect(screen.getByText('Run 12 steps')).toBeTruthy();
  expect(screen.queryByRole('list')).toBeNull();
});

it('marks the free steps of a mixed run, and does not call them paid', () => {
  const steps = entry.summary.steps?.map((step, index) => (index === 1 ? { ...step, free: true as const } : step));
  show({ ...entry, summary: { ...entry.summary, steps } });
  expect(within(screen.getByRole('list')).getAllByRole('listitem').map(row => within(row).queryByText('Free') !== null)).toEqual(Array.from({ length: STEP_COUNT }, (_, index) => index === 1));
  expect(screen.getByText(/Steps marked Free cost nothing/)).toBeTruthy();
  expect(screen.queryByText(/Every step uses a paid service/)).toBeNull();
});
