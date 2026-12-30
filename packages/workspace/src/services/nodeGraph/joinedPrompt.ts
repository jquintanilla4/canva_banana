export const joinPromptTexts = (wiredText: string, ownText: string): string => {
  if (!ownText.trim()) return wiredText;
  return wiredText.trim() ? `${wiredText.trimEnd()}\n\n${ownText.trimStart()}` : ownText;
};
