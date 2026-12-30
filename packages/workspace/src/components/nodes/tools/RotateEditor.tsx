import { useLocale } from '../../../localization/LocaleProvider';
import { turnBy } from '../../../services/nodeGraph/toolSettings';
import { useNodeActions } from '../NodeViewContext';
import { ToolButton } from './ToolButton';
import { ToolFieldRow, ToolRow, type ToolEditorProps } from './ToolFields';

const QUARTER_TURN = 90;

export const RotateEditor = (props: ToolEditorProps<'rotate'>) => {
  const { t } = useLocale();
  const { edits, editors } = useNodeActions();
  const turn = (degrees: number) => () => {
    editors.flush();
    edits.updateTool(props.id, current => (current.tool === 'rotate' ? turnBy(current, degrees) : current));
  };
  return (
    <>
      <ToolFieldRow {...props} names={['degrees']} />
      <ToolRow>
        <ToolButton onClick={turn(-QUARTER_TURN)}>{t('nodes.tool.turnLeft')}</ToolButton>
        <ToolButton onClick={turn(QUARTER_TURN)}>{t('nodes.tool.turnRight')}</ToolButton>
      </ToolRow>
      <ToolFieldRow {...props} names={['flipHorizontal', 'flipVertical']} />
    </>
  );
};
