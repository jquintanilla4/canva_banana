import { Type } from '@earendil-works/pi-ai';
import { defineTool } from './defineTool';

export const MAX_PROMPT_CHARS = 12000;

export const setPromptTool = defineTool({
  name: 'set_prompt',
  toolClass: 'free',
  description: 'Write a generation prompt for the user. With apply true (the default) it replaces the prompt bar text, and the user can restore the old text from the chat. With apply false it only shows the prompt in the chat with a button to use it. Use apply false when the user asked for suggestions or alternatives.',
  parameters: Type.Object({
    text: Type.String({ minLength: 1, maxLength: MAX_PROMPT_CHARS }),
    apply: Type.Optional(Type.Boolean()),
  }),
  run: ({ text, apply = true }, { host }) => {
    const snapshot = host.getSnapshot();
    const previous = snapshot.prompt;
    if (apply) host.setPrompt(text);
    return {
      result: { applied: apply, mode: snapshot.mode },
      card: { kind: 'promptDraft', mode: snapshot.mode, text, ...(apply && previous && previous !== text ? { previous } : {}) },
    };
  },
});

export const promptTools = [setPromptTool];
