import React from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import type { AgentItemPreview } from '../../services/canvasAgent/types';

export const AgentMediaThumb: React.FC<{ preview: AgentItemPreview | null; size?: 'sm' | 'md' }> = ({ preview, size = 'md' }) => {
  const { t } = useLocale();
  const box = size === 'sm' ? 'h-10 w-10' : 'h-16 w-16';
  const frame = `${box} shrink-0 overflow-hidden rounded-md border border-white/10 bg-black/40`;
  if (!preview) {
    return <div className={`${frame} flex items-center justify-center text-[10px] text-gray-500`}>{t('agent.result.missing')}</div>;
  }
  if (preview.mediaType === 'image' && preview.src) {
    return <img src={preview.src} alt="" className={`${frame} object-cover`} />;
  }
  if (preview.mediaType === 'video' && preview.src) {
    return <video src={preview.src} muted playsInline preload="metadata" className={`${frame} object-cover`} />;
  }
  const label = preview.mediaType === 'audio' ? t('agent.media.audio') : preview.mediaType === 'video' ? t('agent.media.video') : t('agent.media.image');
  return <div className={`${frame} flex items-center justify-center text-[10px] text-gray-400`}>{label}</div>;
};
