import { useClipLength } from '../../../hooks/useClipLength';
import { useLocale } from '../../../localization/LocaleProvider';
import { formatClipTime, listToolNotes } from '../../../services/nodeGraph/toolSettings';
import type { MediaToolSettings } from '../../../services/nodeGraph/types';
import type { CanvasImage } from '../../../types';
import { CropEditor } from './CropEditor';
import { FrameEditor } from './FrameEditor';
import { ResizeEditor } from './ResizeEditor';
import { RotateEditor } from './RotateEditor';
import { ToolLine } from './ToolFields';
import { TrimEditor } from './TrimEditor';

type ToolSettingsProps = { id: string; settings: MediaToolSettings; item?: CanvasImage };

const ToolEditor = ({ id, settings, item }: ToolSettingsProps) => {
  switch (settings.tool) {
    case 'crop': return <CropEditor id={id} settings={settings} item={item} />;
    case 'resize': return <ResizeEditor id={id} settings={settings} item={item} />;
    case 'rotate': return <RotateEditor id={id} settings={settings} item={item} />;
    case 'captureFrame': return <FrameEditor id={id} settings={settings} item={item} />;
    case 'trim': return <TrimEditor id={id} settings={settings} item={item} />;
    case 'extractAudio': return null;
  }
};

export const ToolSettings = ({ id, settings, item }: ToolSettingsProps) => {
  const { t } = useLocale();
  const time = formatClipTime(useClipLength(item) ?? 0);
  return (
    <>
      <ToolEditor id={id} settings={settings} item={item} />
      {listToolNotes(settings, item).map(note => <ToolLine key={note} isNote>{t(`nodes.tool.note.${note}`, { time })}</ToolLine>)}
    </>
  );
};
