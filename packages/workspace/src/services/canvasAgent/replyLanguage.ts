import type { AgentMessage } from '@earendil-works/pi-agent-core';

const HAN = /\p{Script=Han}/gu;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/gu;
const HANGUL = /\p{Script=Hangul}/gu;
const LATIN_WORD = /\p{Script=Latin}+/gu;

const LANGUAGE_NOTES = {
  Japanese: '（アプリからの注記：ユーザーへの文章は、ツールを使う前の最初のひとこと（例：「まずキャンバスを確認します。」）も含めて、すべて日本語で書いてください。英語で書き始めないでください。）',
  Korean: '(앱 안내: 사용자에게 쓰는 글은 도구를 쓰기 전 첫마디(예: “먼저 캔버스를 확인할게요.”)까지 모두 한국어로 써 주세요. 영어로 시작하지 마세요.)',
  Chinese: '（应用提示：写给用户的所有文字，包括使用工具前的第一句话（例如“我先看看画布。”），都请用中文，并与用户使用相同的简体或繁体。不要用英文开头。）',
} as const;

type ReplyLanguage = keyof typeof LANGUAGE_NOTES;

const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;

export const detectReplyLanguage = (text: string): ReplyLanguage | null => {
  const kana = count(text, KANA);
  const hangul = count(text, HANGUL);
  const han = count(text, HAN);
  const words = count(text, LATIN_WORD);
  if (kana + hangul + han === 0 || kana + hangul + han < words) return null;
  if (hangul > kana) return 'Korean';
  return kana > 0 ? 'Japanese' : 'Chinese';
};

const textOf = (content: unknown): string => {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map(part => (typeof part?.text === 'string' ? part.text : '')).join('\n');
};

const withNote = (message: AgentMessage, note: string): AgentMessage => {
  if (!('content' in message)) return message;
  const content = typeof message.content === 'string' ? `${message.content}\n\n${note}` : [...(message.content as unknown[]), { type: 'text', text: note }];
  return { ...message, content } as AgentMessage;
};

export const addReplyLanguage = (messages: AgentMessage[]): AgentMessage[] => {
  let changed = false;
  const annotated = messages.map(entry => {
    if (entry.role !== 'user' || !('content' in entry)) return entry;
    const language = detectReplyLanguage(textOf(entry.content));
    if (!language) return entry;
    changed = true;
    return withNote(entry, LANGUAGE_NOTES[language]);
  });
  return changed ? annotated : messages;
};
