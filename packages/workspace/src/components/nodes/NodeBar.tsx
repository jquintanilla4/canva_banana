import type { ReactElement, RefObject } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import type { AddChoice } from '../../services/nodeGraph/newNodes';
import { getPortColor } from '../../services/nodeGraph/nodePresentation';
import { FLOATING_EDGE_CONTROL_BOTTOM_OFFSET } from '../../utils/promptBarFooterLayout';
import { ChevronDownIcon, GenerateImageNodeIcon, GenerateVideoNodeIcon, PictureNodeIcon, PlayIcon, ShowSettingsIcon, TextNodeIcon, TidyIcon, ToolsIcon, WorkflowsIcon } from '../Icons';
import { Tooltip } from '../Tooltip';
import { getToolItems } from './NodeAddMenu';
import { NodeMenu } from './NodeMenu';

const MIN_LABELLED_WIDTH = 1200;
const MIN_INSET_WIDTH = 560;
const CHOICES = [
  { id: 'media', Icon: PictureNodeIcon },
  { id: 'text', Icon: TextNodeIcon, color: getPortColor('text') },
  { id: 'image', Icon: GenerateImageNodeIcon, color: getPortColor('image') },
  { id: 'video', Icon: GenerateVideoNodeIcon, color: getPortColor('video') },
] as const;

const ITEM_CLASS_NAME = 'flex h-[30px] shrink-0 items-center justify-center gap-[8px] whitespace-nowrap rounded-[7px] text-[12px] leading-[16px] text-gray-100 transition-colors hover:bg-[#252a33] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-300/70 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent';

const BarItem = ({ label, hasLabel, children }: { label: string; hasLabel: boolean; children: ReactElement }) => (
  hasLabel ? children : <Tooltip label={label}>{children}</Tooltip>
);

type NodeBarProps = {
  paneWidth: number;
  canTidy: boolean;
  canRun: boolean;
  runsSelected: boolean;
  showSettings: boolean;
  areWorkflowsOpen: boolean;
  workflowsButtonRef: RefObject<HTMLButtonElement | null>;
  onToggleWorkflows: () => void;
  onRun: () => void;
  onAdd: (choice: AddChoice) => void;
  onTidy: () => void;
  onShowSettingsChange: (isShown: boolean) => void;
};

const getInset = (paneWidth: number): string => {
  if (paneWidth >= MIN_LABELLED_WIDTH) return 'inset-x-[194px]';
  return paneWidth >= MIN_INSET_WIDTH ? 'left-[68px] right-[194px]' : 'left-[8px] right-[172px]';
};

export const NodeBar = ({
  paneWidth, canTidy, canRun, runsSelected, showSettings, areWorkflowsOpen, workflowsButtonRef, onToggleWorkflows, onRun, onAdd, onTidy, onShowSettingsChange,
}: NodeBarProps) => {
  const { t } = useLocale();
  const runLabel = t(runsSelected ? 'nodes.runSelected' : 'nodes.runAll');
  const hasLabels = paneWidth >= MIN_LABELLED_WIDTH;
  const spacing = hasLabels ? 'px-[10px]' : 'w-[32px]';
  return (
    <div
      className={`pointer-events-none absolute z-10 flex justify-center ${getInset(paneWidth)}`}
      style={{ bottom: FLOATING_EDGE_CONTROL_BOTTOM_OFFSET }}
    >
      <div
        role="toolbar"
        aria-label={t('nodes.bar.label')}
        className="pointer-events-auto -mb-[4px] flex items-center gap-[2px] rounded-[11px] border border-[#343a44] bg-[#15181e]/95 p-[4px] shadow-[0_8px_24px_rgb(0_0_0_/_0.5)]"
        data-testid="node-bar"
        data-labelled={hasLabels || undefined}
      >
        {CHOICES.map(({ id, Icon, ...choice }) => {
          const label = t(`nodes.add.${id}`);
          const color = 'color' in choice ? choice.color : undefined;
          return (
            <BarItem key={id} label={label} hasLabel={hasLabels}>
              <button type="button" aria-label={label} onClick={() => onAdd(id)} className={`${ITEM_CLASS_NAME} ${spacing}`}>
                {hasLabels
                  ? color && <span className="size-[8px] rounded-[3px]" style={{ backgroundColor: color }} aria-hidden="true" />
                  : <Icon className="size-[15px]" color={color} aria-hidden="true" />}
                {hasLabels && label}
              </button>
            </BarItem>
          );
        })}
        <BarItem label={t('nodes.tools')} hasLabel={hasLabels}>
          <NodeMenu label={t('nodes.tools')} items={getToolItems(t, onAdd)} className={`${ITEM_CLASS_NAME} ${spacing}`}>
            {hasLabels ? t('nodes.tools') : <ToolsIcon className="size-[14px]" aria-hidden="true" />}
            {hasLabels && <ChevronDownIcon className="size-[8px] text-gray-400" aria-hidden="true" />}
          </NodeMenu>
        </BarItem>
        <BarItem label={t('nodes.workflows.title')} hasLabel={hasLabels}>
          <button
            ref={workflowsButtonRef}
            type="button"
            aria-label={t('nodes.workflows.title')}
            aria-haspopup="dialog"
            aria-expanded={areWorkflowsOpen}
            onClick={onToggleWorkflows}
            className={`${ITEM_CLASS_NAME} ${spacing}`}
          >
            {hasLabels ? t('nodes.workflows.title') : <WorkflowsIcon className="size-[14px]" aria-hidden="true" />}
            {hasLabels && <ChevronDownIcon className="size-[8px] text-gray-400" aria-hidden="true" />}
          </button>
        </BarItem>
        <span className="mx-[4px] h-[18px] w-px shrink-0 bg-[#343a44]" aria-hidden="true" />
        <BarItem label={t('nodes.tidy')} hasLabel={hasLabels}>
          <button type="button" aria-label={t('nodes.tidy')} disabled={!canTidy} onClick={onTidy} className={`${ITEM_CLASS_NAME} ${spacing}`}>
            {hasLabels ? t('nodes.tidy') : <TidyIcon className="size-[14px]" aria-hidden="true" />}
          </button>
        </BarItem>
        <BarItem label={t('nodes.showSettings')} hasLabel={hasLabels}>
          <button
            type="button"
            role="switch"
            aria-checked={showSettings}
            aria-label={t('nodes.showSettings')}
            onClick={() => onShowSettingsChange(!showSettings)}
            className={`${ITEM_CLASS_NAME} ${spacing}`}
          >
            {hasLabels ? t('nodes.showSettings') : <ShowSettingsIcon className="size-[14px]" color={showSettings ? '#93c5fd' : undefined} aria-hidden="true" />}
            {hasLabels && (
              <span className={`relative h-[14px] w-[26px] rounded-full transition-colors motion-reduce:transition-none ${showSettings ? 'bg-blue-500' : 'bg-[#3f4754]'}`} aria-hidden="true">
                <span className={`absolute left-[2px] top-[2px] size-[10px] rounded-full bg-white transition-transform motion-reduce:transition-none ${showSettings ? 'translate-x-[12px]' : ''}`} />
              </span>
            )}
          </button>
        </BarItem>
        <BarItem label={runLabel} hasLabel={hasLabels}>
          <button
            type="button"
            aria-label={runLabel}
            disabled={!canRun}
            onClick={onRun}
            className={`ml-[4px] flex h-[30px] shrink-0 items-center justify-center gap-[7px] whitespace-nowrap rounded-[7px] bg-blue-600 text-[12px] font-semibold text-white transition-colors hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300/70 disabled:cursor-not-allowed disabled:bg-[#252a33] disabled:text-gray-400 ${hasLabels ? 'px-[13px]' : 'w-[36px]'}`}
          >
            <PlayIcon className="size-[10px]" aria-hidden="true" />
            {hasLabels && runLabel}
          </button>
        </BarItem>
      </div>
    </div>
  );
};
