import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LocaleProvider } from '../../localization/LocaleProvider';
import type { ResultCard } from '../../services/canvasAgent/transcriptTypes';
import { ChatResultCard, type ResultCardActions } from '../chat/ChatResultCard';

afterEach(cleanup);

const actions: ResultCardActions = {
  usePrompt: vi.fn(), getPreview: () => null, select: vi.fn(), remove: vi.fn(), getJob: () => undefined, getPlacedMediaIds: () => [], subscribeJobs: () => () => undefined,
  canUndoEdit: () => false, undoEdit: () => false, subscribeCanvas: () => () => undefined,
  batch: { available: false, getBatch: vi.fn(), getRow: vi.fn(), readImage: vi.fn(), cancel: vi.fn(), place: vi.fn() },
};

it.each([
  ['Added 2', {}],
  ['Added 2 with FLUX', { modelLabel: 'FLUX' }],
  ['Added 1, replaced 1', { replacedCount: 1 }],
  ['Replaced 2', { replacedCount: 2 }],
])('says "%s"', (text, change) => {
  const card: ResultCard = { kind: 'media', mediaIds: ['a', 'b'], mediaType: 'image', modelLabel: '', ...change };
  render(<LocaleProvider standalone hasDesktopBridge={false}><ChatResultCard card={card} actions={actions} /></LocaleProvider>);
  expect(screen.getByText(text)).toBeTruthy();
});
