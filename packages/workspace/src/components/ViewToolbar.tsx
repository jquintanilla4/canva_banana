import { useLocale } from '../localization/LocaleProvider';
import React from 'react';
import { MetadataIcon, ZoomToFitIcon, BlindTestIcon, MapIcon } from './Icons';
import { Tooltip } from './Tooltip';
import { KEYBOARD_SHORTCUT_LABELS } from '../utils/keyboardShortcutLabels';
import { FLOATING_EDGE_CONTROL_BOTTOM_OFFSET, FLOATING_EDGE_CONTROL_SIDE_OFFSET } from '../utils/promptBarFooterLayout';

interface ViewToolbarProps {
  onZoomToFit: () => void;
  disabled: boolean;
  metadataVisible: boolean;
  onToggleMetadata: () => void;
  blindTestEnabled: boolean;
  openSourceAliasEnabled: boolean;
  onToggleBlindTest: (event: React.MouseEvent<HTMLButtonElement>) => void;
  isMapOpen: boolean;
  onToggleMap: () => void;
}

export const ViewToolbar: React.FC<ViewToolbarProps> = ({
  onZoomToFit,
  disabled,
  metadataVisible,
  onToggleMetadata,
  blindTestEnabled,
  openSourceAliasEnabled,
  onToggleBlindTest,
  isMapOpen,
  onToggleMap,
}) => {
  const { t } = useLocale();
  // Lightweight view controls separate from the main tool palette.
  const metadataButtonClasses = metadataVisible
    ? 'bg-blue-500 hover:bg-blue-400'
    : 'bg-gray-700 hover:bg-gray-600';
  const blindTestActive = blindTestEnabled || openSourceAliasEnabled;
  const blindTestButtonClasses = blindTestActive
    ? 'bg-blue-500 hover:bg-blue-400'
    : 'bg-gray-700 hover:bg-gray-600';
  const blindTestTitle = blindTestEnabled
    ? t('view.disableBlind')
    : openSourceAliasEnabled
      ? t('view.disableAlias')
      : t('view.enableBlind');
  const metadataTitle = metadataVisible ? t('view.hideMetadata') : t('view.showMetadata');
  const mapTitle = t(isMapOpen ? 'view.map.hide' : 'view.map.show');

  return (
    <div
      className="absolute z-40 flex items-center space-x-2"
      style={{ bottom: FLOATING_EDGE_CONTROL_BOTTOM_OFFSET, right: FLOATING_EDGE_CONTROL_SIDE_OFFSET }}
      data-testid="view-toolbar-root"
    >
      <Tooltip label={blindTestTitle} placement="top">
        <button
          type="button"
          onClick={onToggleBlindTest}
          aria-label={blindTestTitle}
          aria-pressed={blindTestActive}
          className={`p-2 rounded-md border-none outline-none focus:outline-none focus:ring-0 shadow-none transition-colors duration-200 text-white ${blindTestButtonClasses}`}
        >
          <BlindTestIcon className="w-5 h-5" />
        </button>
      </Tooltip>
      <Tooltip label={metadataTitle} placement="top">
        <button
          type="button"
          onClick={onToggleMetadata}
          aria-label={metadataTitle}
          aria-pressed={metadataVisible}
          className={`p-2 rounded-md border-none outline-none focus:outline-none focus:ring-0 shadow-none transition-colors duration-200 text-white ${metadataButtonClasses}`}
        >
          <MetadataIcon className="w-5 h-5" />
        </button>
      </Tooltip>
      <Tooltip label={t('view.zoomFit')} shortcut={KEYBOARD_SHORTCUT_LABELS.zoomToFit}>
        <button
          type="button"
          onClick={onZoomToFit}
          disabled={disabled}
          aria-label={`${t('view.zoomFit')} (${KEYBOARD_SHORTCUT_LABELS.zoomToFit})`}
          className="p-2 rounded-md border-none outline-none focus:outline-none focus:ring-0 shadow-none transition-colors duration-200 bg-gray-700 hover:bg-gray-600 text-white disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <ZoomToFitIcon className="w-5 h-5" />
        </button>
      </Tooltip>
      <Tooltip label={mapTitle} placement="top">
        <button
          type="button"
          onClick={onToggleMap}
          disabled={disabled}
          aria-label={mapTitle}
          aria-pressed={isMapOpen}
          className={`p-2 rounded-md border-none outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70 shadow-none transition-colors duration-200 text-white disabled:opacity-50 disabled:cursor-not-allowed ${isMapOpen ? 'bg-blue-500 hover:bg-blue-400' : 'bg-gray-700 hover:bg-gray-600'}`}
        >
          <MapIcon className="w-5 h-5" />
        </button>
      </Tooltip>
    </div>
  );
};
