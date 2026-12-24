import { useLocale } from '../../../localization/LocaleProvider';
import { resolveResizePixels } from '../../../services/nodeGraph/toolGeometry';
import { formatPixels, getToolInput } from '../../../services/nodeGraph/toolSettings';
import { ToolFieldRow, ToolLine, type ToolEditorProps } from './ToolFields';

export const ResizeEditor = ({ id, settings, item }: ToolEditorProps<'resize'>) => {
  const { t } = useLocale();
  const input = getToolInput(item);
  const common = { id, settings, item };
  return (
    <>
      <ToolFieldRow {...common} names={['mode']} />
      {settings.mode === 'exact'
        ? (
          <>
            <ToolFieldRow {...common} names={['width', 'height']} />
            <ToolFieldRow {...common} names={['keepRatio']} />
          </>
        )
        : <ToolFieldRow {...common} names={[settings.mode]} />}
      {input && input.width > 0 && <ToolLine>{t('nodes.tool.resultSize', { size: formatPixels(resolveResizePixels(settings, input)) })}</ToolLine>}
    </>
  );
};
