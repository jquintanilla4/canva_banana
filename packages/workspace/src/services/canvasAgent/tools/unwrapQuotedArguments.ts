const FREE_TEXT_FIELDS = new Set(['prompt', 'negativePrompt', 'secondPrompt', 'instruction', 'text', 'description', 'promptContains']);
const WRAPPED_IN_QUOTES = /^"([^"]+)"$/;

export const unwrapQuotedArguments = (value: unknown): unknown => {
  if (typeof value === 'string') return WRAPPED_IN_QUOTES.exec(value)?.[1] ?? value;
  if (Array.isArray(value)) return value.map(unwrapQuotedArguments);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([name, entry]) => [name, FREE_TEXT_FIELDS.has(name) ? entry : unwrapQuotedArguments(entry)]));
};
