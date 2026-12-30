import { vi } from 'vitest';
import type { CanvasItemActions } from '../hooks/useCanvasItemActions';

export const createItemActions = (overrides: Partial<CanvasItemActions> = {}): CanvasItemActions => ({
  onImageOrderChange: vi.fn(),
  onStartCrop: vi.fn(),
  onStartTransform: vi.fn(),
  onImagePromptCopy: vi.fn(),
  onMetadataToPromptBar: vi.fn(),
  onImageDuplicate: vi.fn(),
  onToggleFavorite: vi.fn(),
  onSetFavorites: vi.fn(),
  onRerunGeneration: vi.fn(),
  ...overrides,
});
