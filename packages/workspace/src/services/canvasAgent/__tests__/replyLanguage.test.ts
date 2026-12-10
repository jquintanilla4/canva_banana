import type { AgentMessage } from '@earendil-works/pi-agent-core';
import { describe, expect, it } from 'vitest';
import { prepareAgentContext } from '../createCanvasAgent';
import { detectReplyLanguage } from '../replyLanguage';

const user = (content: string): AgentMessage => ({ role: 'user', content, timestamp: 0 });
const contents = (messages: AgentMessage[]) => messages.map(message => (message as { content: string }).content);

describe('reply language', () => {
  it.each([
    ['falのSeedream 5.5を使ってください', 'Japanese'],
    ['请用 fal 的 HappyWan 把这张图做成动画，480p', 'Chinese'],
    ['가을 사진을 밤으로 바꿔 주세요', 'Korean'],
    ['Make the autumn picture a night scene', null],
    ['Add the text 秋の湖 to the top of the autumn picture', null],
    ['Haz que la foto sea de noche', null],
    ['', null],
  ])('reads %s as %s', (text, language) => {
    expect(detectReplyLanguage(text)).toBe(language);
  });

  it('notes the language on the latest user message only, without changing the saved one', () => {
    const messages = [user('秋の写真を夜にして'), user('把它做成动画')];
    const [first, second] = contents(prepareAgentContext(messages));
    expect(first).toBe('秋の写真を夜にして');
    expect(second).toContain('都请用中文');
    expect(second.startsWith('把它做成动画')).toBe(true);
    expect(contents(messages)[1]).toBe('把它做成动画');
    const long = contents(prepareAgentContext([user('秋'.repeat(30_000))]))[0];
    expect(long.length).toBeLessThan(16_000);
    expect(long).toContain('都请用中文');
    const english = [user('秋の写真を夜にして'), user('Now animate it')];
    expect(prepareAgentContext(english)).toBe(english);
  });
});
