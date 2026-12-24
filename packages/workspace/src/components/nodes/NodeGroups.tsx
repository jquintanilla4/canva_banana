import { useId, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { useReactFlow, ViewportPortal } from '@xyflow/react';
import { areAllBypassed, canBypass } from '../../services/nodeGraph/bypass';
import { isBypassShortcut } from '../../hooks/useNodeViewShortcuts';
import { useLocale } from '../../localization/LocaleProvider';
import type { FlowNode } from '../../services/nodeGraph/flowElements';
import { getGroupFrame, GROUP_COLORS, GROUP_MARGIN, MAX_GROUP_TITLE_CHARS, type GroupChanges } from '../../services/nodeGraph/groups';
import { getPortColor } from '../../services/nodeGraph/nodePresentation';
import type { NodeGroup } from '../../services/nodeGraph/types';
import type { Point } from '../../types';
import { BypassIcon, KebabIcon, PlayIcon, RenameIcon, UngroupIcon, WorkflowsIcon } from '../Icons';
import { NodeMenu, NodeMenuList, type NodeMenuItem } from './NodeMenu';
import { NodeNameField } from './NodeNameField';
import type { PopoverAnchor } from './NodePopover';
import { useNodeLod } from './NodeViewContext';

const DRAG_THRESHOLD = 3;
const ARROW_STEP = 10;
const LARGE_ARROW_STEP = 40;
const ARROWS: Partial<Record<string, Point>> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
};
const ONLY_WHEN_READABLE = 'group-data-[lod=compact]/nodes:hidden group-data-[lod=far]/nodes:hidden';

const ColorDot = (color: string) => function GroupColorDot() {
  return <span className="flex size-[15px] shrink-0 items-center justify-center" aria-hidden="true"><span className="size-[12px] rounded-[4px]" style={{ backgroundColor: color }} /></span>;
};
const COLOR_DOTS = { text: ColorDot(getPortColor('text')), image: ColorDot(getPortColor('image')), video: ColorDot(getPortColor('video')), audio: ColorDot(getPortColor('audio')) };

type GroupFrameProps = {
  group: NodeGroup;
  members: readonly FlowNode[];
  isRenaming: boolean;
  isRunDisabled: boolean;
  onRenamingChange: (isRenaming: boolean) => void;
  onUpdate: (changes: GroupChanges) => void;
  onUngroup: () => void;
  onRun: () => void;
  onSetBypass: (isBypassed: boolean) => void;
  onSaveWorkflow: () => void;
  onMove: (positions: ReadonlyMap<string, Point>) => void;
  onMoveStart: () => void;
  onMoveEnd: () => void;
};

const GroupFrame = ({ group, members, isRenaming, isRunDisabled, onRenamingChange, onUpdate, onUngroup, onRun, onSetBypass, onSaveWorkflow, onMove, onMoveStart, onMoveEnd }: GroupFrameProps) => {
  const { t } = useLocale();
  const { getZoom } = useReactFlow();
  const drag = useRef<{ pointerId: number; start: Point; origins: ReadonlyMap<string, Point>; hasMoved: boolean } | null>(null);
  const hasDragged = useRef(false);
  const handleRef = useRef<HTMLButtonElement>(null);
  const [menuAnchor, setMenuAnchor] = useState<PopoverAnchor | null>(null);
  const lod = useNodeLod();
  const helpId = useId();
  const frame = getGroupFrame(members.map(({ position, width = 0, height = 0 }) => ({ ...position, width, height })));
  if (!frame) return null;
  const { title, color } = group;
  const views = members.map(({ data }) => data.view);
  const isOff = areAllBypassed(views);
  const tint = getPortColor(color);

  const moveBy = (origins: ReadonlyMap<string, Point>, { x, y }: Point) => (
    onMove(new Map([...origins].map(([id, origin]) => [id, { x: origin.x + x, y: origin.y + y }])))
  );
  const readOrigins = () => new Map(members.map(({ id, position }) => [id, position]));

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    hasDragged.current = false;
    drag.current = { pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, origins: readOrigins(), hasMoved: false };
  };
  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const { current } = drag;
    if (!current || current.pointerId !== event.pointerId) return;
    const delta = { x: event.clientX - current.start.x, y: event.clientY - current.start.y };
    if (!current.hasMoved) {
      if (Math.hypot(delta.x, delta.y) < DRAG_THRESHOLD) return;
      current.hasMoved = true;
      hasDragged.current = true;
      onMoveStart();
    }
    const zoom = getZoom();
    moveBy(current.origins, { x: delta.x / zoom, y: delta.y / zoom });
  };
  const handlePointerEnd = (event: PointerEvent<HTMLButtonElement>) => {
    const { current } = drag;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    if (current.hasMoved) onMoveEnd();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (isBypassShortcut(event)) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) onSetBypass(!isOff);
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const arrow = ARROWS[event.key];
    const isRename = event.key === 'Enter' || event.key === 'F2';
    const isRemove = event.key === 'Delete' || event.key === 'Backspace';
    if (!arrow && !isRename && !isRemove) return;
    event.preventDefault();
    event.stopPropagation();
    if (arrow) moveBy(readOrigins(), { x: arrow.x * (event.shiftKey ? LARGE_ARROW_STEP : ARROW_STEP), y: arrow.y * (event.shiftKey ? LARGE_ARROW_STEP : ARROW_STEP) });
    else if (isRename) onRenamingChange(true);
    else onUngroup();
  };

  const openMenuAt = (event: MouseEvent<HTMLButtonElement>) => {
    const isFromKeyboard = event.detail === 0 && event.type === 'click';
    setMenuAnchor(isFromKeyboard ? event.currentTarget : { x: event.clientX, y: event.clientY });
  };
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0 || (lod !== 'full' && !hasDragged.current)) openMenuAt(event);
  };

  const menuItems: NodeMenuItem[] = [
    { id: 'run', label: t('nodes.group.run'), Icon: PlayIcon, disabled: isRunDisabled, onSelect: onRun },
    { id: 'bypass', label: t(isOff ? 'nodes.bypass.turnOff' : 'nodes.bypass.group'), Icon: BypassIcon, disabled: !views.some(canBypass), onSelect: () => onSetBypass(!isOff) },
    { id: 'rename', label: t('nodes.group.rename'), Icon: RenameIcon, onSelect: () => onRenamingChange(true) },
    ...GROUP_COLORS.map((option, index): NodeMenuItem => ({
      id: option, label: t(`nodes.group.color.${option}`), Icon: COLOR_DOTS[option], isChecked: option === color, startsGroup: index === 0, onSelect: () => onUpdate({ color: option }),
    })),
    { id: 'saveWorkflow', label: t('nodes.workflows.save'), Icon: WorkflowsIcon, startsGroup: true, onSelect: onSaveWorkflow },
    { id: 'ungroup', label: t('nodes.group.ungroup'), Icon: UngroupIcon, onSelect: onUngroup },
  ];

  return (
    <div
      className="pointer-events-none absolute -z-10 rounded-[12px] border"
      style={{
        left: frame.x, top: frame.y, width: frame.width, height: frame.height,
        borderColor: `color-mix(in srgb, ${tint} 48%, transparent)`, backgroundColor: `color-mix(in srgb, ${tint} 6%, transparent)`,
      }}
      data-testid="node-group"
      data-group-id={group.id}
    >
      <div className="nopan relative flex items-center gap-[8px] pl-[16px] pr-[12px]" style={{ height: GROUP_MARGIN.top - 8 }}>
        <button
          ref={handleRef}
          type="button"
          aria-label={t('nodes.group.label', { name: title, count: members.length })}
          aria-describedby={helpId}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onKeyDown={handleKeyDown}
          onClick={handleClick}
          onContextMenu={event => {
            event.preventDefault();
            event.stopPropagation();
            openMenuAt(event);
          }}
          onDoubleClick={event => {
            event.stopPropagation();
            if (lod === 'full') onRenamingChange(true);
          }}
          className="pointer-events-auto absolute inset-0 cursor-grab touch-none rounded-t-[11px] group-data-[lod=far]/nodes:-top-[60px] outline-none focus-visible:shadow-[inset_0_0_0_2px_rgb(125_211_252_/_0.7)] active:cursor-grabbing"
          data-testid="node-group-handle"
        />
        <span id={helpId} className="sr-only">{t('nodes.group.help')}</span>
        <div className="relative min-w-0 flex-1">
          {isRenaming
            ? (
              <NodeNameField
                id={group.id}
                name={title}
                label={t('nodes.group.name')}
                maxLength={MAX_GROUP_TITLE_CHARS}
                className="pointer-events-auto h-[28px] w-[280px] rounded-[6px] px-[8px] text-[14px] group-data-[lod=compact]/nodes:h-[44px] group-data-[lod=compact]/nodes:w-[460px] group-data-[lod=compact]/nodes:text-[26px] group-data-[lod=far]/nodes:h-[64px] group-data-[lod=far]/nodes:w-[700px] group-data-[lod=far]/nodes:text-[44px]"
                style={{ color: tint }}
                onDone={next => {
                  if (next !== null) onUpdate({ title: next });
                  onRenamingChange(false);
                  if (handleRef.current?.parentElement?.contains(document.activeElement)) handleRef.current.focus({ preventScroll: true });
                }}
              />
            )
            : <span className="block truncate text-[14px] font-semibold leading-[20px] group-data-[lod=compact]/nodes:text-[26px] group-data-[lod=compact]/nodes:leading-[34px] group-data-[lod=far]/nodes:text-[40px] group-data-[lod=far]/nodes:leading-[46px]" style={{ color: tint }}>{title}</span>}
        </div>
        <button
          type="button"
          disabled={isRunDisabled}
          onClick={onRun}
          className={`pointer-events-auto relative flex h-[26px] shrink-0 items-center gap-[7px] whitespace-nowrap rounded-[6px] bg-[#252a33] px-[11px] text-[12px] text-gray-100 transition-colors hover:bg-[#313845] focus-visible:outline-2 focus-visible:outline-sky-300/70 disabled:cursor-not-allowed disabled:opacity-50 ${ONLY_WHEN_READABLE}`}
        >
          <PlayIcon className="size-[8px]" aria-hidden="true" />
          {t('nodes.group.run')}
        </button>
        <span className={`relative ${ONLY_WHEN_READABLE}`}>
          <NodeMenu
            label={t('nodes.group.options')}
            items={menuItems}
            className="pointer-events-auto flex size-[26px] items-center justify-center rounded-[6px] text-gray-300 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-300/70 aria-expanded:bg-white/15"
          >
            <KebabIcon className="size-[11px]" aria-hidden="true" />
          </NodeMenu>
        </span>
      </div>
      {menuAnchor && (
        <NodeMenuList
          anchor={menuAnchor}
          label={t('nodes.group.options')}
          items={menuItems}
          onClose={restoreFocus => {
            if (restoreFocus) handleRef.current?.focus({ preventScroll: true });
            setMenuAnchor(null);
          }}
        />
      )}
    </div>
  );
};

type NodeGroupsProps = {
  groups: readonly NodeGroup[];
  nodes: readonly FlowNode[];
  toFlowId: (nodeId: string) => string;
  renamingId: string | null;
  isRunDisabled: boolean;
  onRenamingChange: (groupId: string | null) => void;
  onUpdate: (groupId: string, changes: GroupChanges) => void;
  onUngroup: (groupId: string) => void;
  onRun: (groupId: string) => void;
  onSetBypass: (nodeIds: readonly string[], isBypassed: boolean) => void;
  onSaveWorkflow: (nodeIds: readonly string[]) => void;
  onMove: (positions: ReadonlyMap<string, Point>) => void;
  onMoveStart: () => void;
  onMoveEnd: () => void;
};

export const NodeGroups = ({ groups, nodes, toFlowId, renamingId, onRenamingChange, onUpdate, onUngroup, onRun, onSetBypass, onSaveWorkflow, ...shared }: NodeGroupsProps) => {
  if (groups.length === 0) return null;
  const nodesById = new Map(nodes.map(node => [node.id, node]));
  return (
    <ViewportPortal>
      {groups.map(group => (
        <GroupFrame
          key={group.id}
          {...shared}
          group={group}
          members={group.nodeIds.flatMap(nodeId => nodesById.get(toFlowId(nodeId)) ?? [])}
          isRenaming={renamingId === group.id}
          onRenamingChange={isRenaming => onRenamingChange(isRenaming ? group.id : null)}
          onUpdate={changes => onUpdate(group.id, changes)}
          onUngroup={() => onUngroup(group.id)}
          onRun={() => onRun(group.id)}
          onSetBypass={isBypassed => onSetBypass(group.nodeIds, isBypassed)}
          onSaveWorkflow={() => onSaveWorkflow(group.nodeIds)}
        />
      ))}
    </ViewportPortal>
  );
};
