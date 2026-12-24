import type { UiMessage } from '../localization/uiMessage';

export class SnapshotContentError extends Error {
  constructor(message: string, readonly uiMessage: UiMessage) {
    super(message);
  }
}
