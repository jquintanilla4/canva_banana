import { describe, expect, it } from 'vitest';
import { formatMessage, type Locale, type Translate } from '../../../localization/index.mjs';
import { localizeModelOption, localizeModelStatus, localizeModelText } from './modelUiCopy';

const translator = (locale: Locale): Translate => (key, values) => formatMessage(locale, key, values);

describe('model UI translations', () => {
  it.each([
    ['ja', 'Flux 3 の解像度を選択', '最初と最後のフレーム', '4 秒'],
    ['zh-CN', '选择 Flux 3 的分辨率', '首尾帧', '4 秒'],
    ['ko-KR', 'Flux 3 해상도 선택', '첫 프레임과 마지막 프레임', '4초'],
  ] as const)('localizes controls and options in %s', (locale, control, variant, duration) => {
    const t = translator(locale);
    expect(localizeModelText('Select Flux 3 resolution', t)).toBe(control);
    expect(localizeModelOption('First & Last Frame', t)).toBe(variant);
    expect(localizeModelOption('4s', t)).toBe(duration);
    expect(localizeModelOption('PNG', t)).toBe('PNG');
  });

  it('translates known validation messages with their model, limits, and exact reference tokens', () => {
    const t = translator('ko-KR');
    expect(localizeModelStatus('Seedance 2.5 reference videos must each be between 4 and 30 seconds.', t))
      .toBe('Seedance 2.5의 각 참조 동영상 길이는 4~30초여야 합니다.');
    expect(localizeModelStatus('@Video2 does not match any selected Seedance 2.5 reference. Check the canvas label and try again.', t))
      .toContain('@Video2');
    expect(localizeModelStatus('FLUX 3.1 edit supports up to 10 images. Please reduce the number of selected images.', t))
      .toBe('FLUX 3.1 편집은 이미지를 최대 10개 지원합니다. 선택한 이미지 수를 줄여 주세요.');
    expect(localizeModelStatus('Fal.ai FLUX 3.1 edit API did not return an image.', t))
      .toBe('Fal.ai의 FLUX 3.1 편집 API에서 이미지가 반환되지 않았습니다.');
    expect(localizeModelStatus('Failed to extract image data from Fal.ai FLUX 3.1 edit response.', t))
      .toBe('Fal.ai의 FLUX 3.1 편집 응답에서 이미지 데이터를 추출하지 못했습니다.');
    expect(localizeModelStatus('Provider diagnostic: job not found', t)).toBe('Provider diagnostic: job not found');
    expect(localizeModelStatus('This video has no audio.', translator('ja'))).toBe('この動画には音声がありません。');
  });

  it('keeps the source resolutions alongside the localized model tooltip', () => {
    const t = translator('zh-CN');
    expect(localizeModelText('Seedance 2.5 supports 720p, 1080p, 4K and up to 15s.', t))
      .toBe('Seedance 2.5 支持 720p, 1080p, 4K，时长最长 15 秒。');
  });
});
