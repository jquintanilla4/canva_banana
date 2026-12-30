import type { UserMessage } from '@earendil-works/pi-ai';

export const appendUserNote = (message: UserMessage, note: string): UserMessage => ({
  ...message,
  content: typeof message.content === 'string'
    ? `${message.content}\n\n${note}`
    : [...message.content, { type: 'text', text: note }],
});
