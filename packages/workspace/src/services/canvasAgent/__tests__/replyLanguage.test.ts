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

  it('annotates each CJK user message stably across turns without mutating saved messages', () => {
    const turn1 = [user('秋の写真を夜にして')];
    const [firstTurn1] = contents(prepareAgentContext(turn1));
    expect(firstTurn1).toContain('日本語');
    expect(firstTurn1.startsWith('秋の写真を夜にして')).toBe(true);

    const turn2 = [...turn1, user('把它做成动画')];
    const [firstTurn2, secondTurn2] = contents(prepareAgentContext(turn2));
    expect(firstTurn2).toBe(firstTurn1);
    expect(secondTurn2).toContain('都请用中文');
    expect(secondTurn2.startsWith('把它做成动画')).toBe(true);
    expect(contents(turn2)).toEqual(['秋の写真を夜にして', '把它做成动画']);

    const long = contents(prepareAgentContext([user('秋'.repeat(30_000))]))[0];
    expect(long.length).toBeLessThan(16_000);
    expect(long).toContain('都请用中文');

    const mixedEnglish = [...turn1, user('Now animate it')];
    const [keptJa, plainEn] = contents(prepareAgentContext(mixedEnglish));
    expect(keptJa).toBe(firstTurn1);
    expect(plainEn).toBe('Now animate it');

    const englishOnly = [user('Make it night'), user('Now animate it')];
    expect(prepareAgentContext(englishOnly)).toBe(englishOnly);
  });
});
