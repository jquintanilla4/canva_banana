import { useLocale } from '../localization/LocaleProvider';
import React, { useState } from 'react';
import type { JimengLegacyCliInstallation, JimengLegacyCliLocation } from '../services/jimengCanvasService';

interface JimengLegacyCliRemovalProps {
  installations: JimengLegacyCliInstallation[];
  buttonClass: string;
  busy: boolean;
  onRemove: (location: JimengLegacyCliLocation) => void;
}

export const JimengLegacyCliRemoval: React.FC<JimengLegacyCliRemovalProps> = ({ installations, buttonClass, busy, onRemove }) => {
  const { t } = useLocale();
  const [confirming, setConfirming] = useState<JimengLegacyCliLocation | null>(null);

  return (
    <div className="mt-4 border-t border-white/10 pt-3 text-xs">
      <h3 className="font-semibold">{t('jimeng.legacy')}</h3>
      <p className="mt-1 text-gray-400">{t('jimeng.legacyDescription')}</p>
      <ul className="mt-2 space-y-3">
        {installations.map(({ location, path }) => (
          <li key={location}>
            <code className="block break-all text-gray-300">{path}</code>
            <button type="button" disabled={busy} aria-expanded={confirming === location} onClick={() => setConfirming(confirming === location ? null : location)} className={`mt-2 ${buttonClass}`}>{t('jimeng.removeLegacy')}</button>
            {confirming === location && (
              <div role="group" aria-label={t('jimeng.confirmLegacy')} className="mt-2 rounded-md border border-amber-300/25 bg-amber-300/5 p-2">
                <p>{t('jimeng.removeExecutable')}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => setConfirming(null)} className={buttonClass}>{t('common.cancel')}</button>
                  <button type="button" disabled={busy} onClick={() => {
                    setConfirming(null);
                    onRemove(location);
                  }} className={buttonClass}>{t('jimeng.confirmRemoval')}</button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};
