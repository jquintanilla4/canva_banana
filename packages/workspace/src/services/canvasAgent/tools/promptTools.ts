import { Type } from '@earendil-works/pi-ai';
import { AgentToolError, defineTool } from './defineTool';
import { activeModelLabel } from './paidRun';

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

export const MAX_NEGATIVE_PROMPT_CHARS = 2000;

export const setNegativePromptTool = defineTool({
  name: 'set_negative_prompt',
  toolClass: 'free',
  description: 'Write the negative prompt (what the video should avoid) in the prompt bar, the way the user would. An empty text clears it. Only some video models have a negative prompt; the value is kept per model family, so switching model can change it. Check get_generation_settings after switching.',
  parameters: Type.Object({
    text: Type.String({ maxLength: MAX_NEGATIVE_PROMPT_CHARS }),
  }),
  run: async ({ text }, { host }) => {
    const model = activeModelLabel(host, host.getSnapshot());
    if (!host.setNegativePrompt(text.trim())) {
      throw new AgentToolError('negative_prompt_unavailable', 'The active model has no negative prompt. Switch to a video model that has one first.', { model });
    }
    await host.waitForRender();
    return { result: { negativePrompt: host.getNegativePrompt().value, model } };
  },
});

export const promptTools = [setPromptTool, setNegativePromptTool];
