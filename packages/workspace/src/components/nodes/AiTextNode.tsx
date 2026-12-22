import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type KeyboardEvent } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useCommittedText } from '../../hooks/useCommittedText';
import { useLocale } from '../../localization/LocaleProvider';
import { renderUiMessage } from '../../localization/uiMessage';
import { isMissingKeyMessage } from '../../services/nodeGraph/aiText';
import { findRunBlock, hasUpstreamRun } from '../../services/nodeGraph/chainPlan';
import type { AiTextNodeView, GraphView } from '../../services/nodeGraph/deriveGraph';
import type { FlowNode, FlowNodeData } from '../../services/nodeGraph/flowElements';
import { getDraftHeight, getInstructionHeight } from '../../services/nodeGraph/nodeMetrics';
import { describeRunFailure } from '../../services/nodeGraph/nodeMessages';
import { getDesktopBridge } from '../../services/runtimeConfig';
import { buildNodeRunInputs, getWritingModelId } from '../../services/nodeGraph/recipe';
import { getPickedDraft, getPickedDraftInfo, MAX_DRAFT_CHARS, MAX_INSTRUCTION_CHARS } from '../../services/nodeGraph/textDrafts';
import { NODE_TEXT_FRAME_CLASS_NAME, NODE_TEXTAREA_CLASS_NAME, NODE_TEXTAREA_STYLE } from '../PromptBarNodeBody';
import { CopyTextButton } from './CopyTextButton';
import { BlockedNote, InterruptedNote, NodeFooter } from './NodeFooter';
import { NodeRunButton, RunWithInputsButton, StopButton } from './NodeRunButton';
import { SectionTitle } from './NodeSettings';
import { NodeShell } from './NodeShell';
import { useNodeActions, useNodeViewData } from './NodeViewContext';
import { useNodeMenuItems } from './useNodeMenuItems';
import { WritingModelField } from './WritingModelField';

const withInstruction = (view: GraphView, { id, node }: AiTextNodeView, instruction: string): GraphView => (
  instruction === node.instruction ? view : {
    ...view, nodes: view.nodes.map(candidate => (candidate.id === id && candidate.kind === 'aiText' ? { ...candidate, node: { ...candidate.node, instruction } } : candidate)),
  }
);

const useLiveText = (id: string): string | undefined => {
  const { liveTexts } = useNodeActions();
  return useSyncExternalStore(liveTexts.subscribe, useCallback(() => liveTexts.get().get(id), [id, liveTexts]));
};

const DraftStrip = ({ count, picked, onPick }: { count: number; picked: number; onPick: (index: number) => void }) => {
  const { t } = useLocale();
  return (
    <div role="group" aria-label={t('nodes.write.drafts')} className="flex h-[32px] shrink-0 gap-[4px] px-[10px] pb-[8px]">
      {Array.from({ length: count }, (_, index) => {
        const label = t('nodes.write.showDraft', { index: index + 1, total: count });
        const isPicked = index === picked;
        return (
          <button
            key={index}
            type="button"
            aria-label={label}
            aria-pressed={isPicked}
            title={label}
            onClick={() => onPick(index)}
            className={`nodrag h-[24px] min-w-[24px] flex-1 rounded-[5px] text-[11.5px] tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-300/70 ${isPicked ? 'bg-[#33404f] font-semibold text-white' : 'bg-[#1f242c] text-gray-400 hover:bg-[#2a303a] hover:text-gray-100'}`}
          >
            {index + 1}
          </button>
        );
      })}
    </div>
  );
};

const DraftNote = ({ id, data: { run }, view: { node } }: { id: string; data: FlowNodeData; view: AiTextNodeView }) => {
  const { t } = useLocale();
  const { openKeys } = useNodeActions();
  if (run?.status === 'failed') {
    const failure = run.message;
    if (typeof failure === 'object' && failure.key === 'chatGPT.limit') {
      return (
        <span className="text-red-300" title={renderUiMessage(failure, t)}>
          <button type="button" onClick={() => getDesktopBridge()?.chatGPT?.usage()} className="nodrag text-sky-300 underline">{t('chatGPT.usage')}</button>
          {' '}{renderUiMessage(failure, t)}
        </span>
      );
    }
    const needsKey = isMissingKeyMessage(failure) && openKeys !== undefined;
    const message = needsKey ? t('nodes.write.noKeyShort', failure.values) : renderUiMessage(failure, t);
    return (
      <span className="text-red-300" title={message}>
        {message}
        {needsKey && <> <button type="button" onClick={openKeys} className="nodrag rounded-[3px] text-sky-300 underline underline-offset-2 hover:text-sky-200 focus-visible:outline-2 focus-visible:outline-sky-300/70">{t('menu.manageKeys')}</button></>}
      </span>
    );
  }
  if (run?.status === 'interrupted') return <InterruptedNote id={id} />;
  if (run?.status === 'running') return null;
  return <>{node.drafts.length > 0 ? t('nodes.write.position', { index: node.pickedDraft + 1, total: node.drafts.length }) : t('nodes.write.none')}</>;
};

const AiTextEditor = ({ id, data, view }: { id: string; data: FlowNodeData; view: AiTextNodeView }) => {
  const { t } = useLocale();
  const { cancelRun, edits, editors, run, runWithInputs } = useNodeActions();
  const { view: graphView, images, models } = useNodeViewData();
  const reasonId = useId();
  const { node } = view;
  const instruction = useCommittedText(node.instruction, text => edits.update(id, { aiText: { instruction: text } }));
  const draft = useCommittedText(getPickedDraft(node) ?? '', text => edits.update(id, { aiText: { draft: text } }));
  const liveText = useLiveText(id);

  const latest = useRef({ instruction, draft });
  useLayoutEffect(() => { latest.current = { instruction, draft }; });
  useEffect(() => editors.register(id, {
    flush: () => {
      latest.current.instruction.flush();
      latest.current.draft.flush();
    },
  }), [editors, id]);

  const isRunning = data.run?.status === 'running';
  const isWaiting = data.run?.status === 'waiting';
  const hasFailed = data.run?.status === 'failed';
  const runBlock = useMemo(() => {
    if (!graphView) return undefined;
    const shownView = withInstruction(graphView, view, instruction.text);
    return findRunBlock(buildNodeRunInputs(shownView, view.id, images), { view: shownView, images }, view.id);
  }, [graphView, images, instruction.text, view]);
  const modelId = getWritingModelId(node.llmModelId);
  const modelProblem = models.writing.problem(modelId);
  const showsRunNote = !modelProblem && (hasFailed || data.run?.status === 'interrupted');
  const canRun = graphView !== null && runBlock === undefined && !modelProblem;
  const reason = isRunning ? undefined : modelProblem ?? (runBlock && describeRunFailure(runBlock, t));
  const hasUpstream = graphView !== null && hasUpstreamRun(graphView, view.id);
  const isInputWaiting = hasUpstream && runBlock?.code === 'input_waiting';
  const shownDraft = isRunning ? liveText ?? draft.text : draft.text;
  const hasDraft = getPickedDraft(node) !== undefined;
  const draftRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (draftRef.current && liveText !== undefined) draftRef.current.scrollTop = draftRef.current.scrollHeight;
  }, [liveText]);

  const runOnShortcut = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    if (!isRunning && !isWaiting && canRun) run(id);
  };

  return (
    <>
      <WritingModelField modelId={modelId} disabled={isRunning} onChange={llmModelId => edits.update(id, { aiText: { llmModelId } })} />
      <div className="shrink-0 px-[10px] py-[6px]">
        <div className={NODE_TEXT_FRAME_CLASS_NAME} style={{ height: getInstructionHeight(node.instruction) }}>
          <textarea
            value={instruction.text}
            onChange={event => instruction.setText(event.target.value)}
            onBlur={instruction.flush}
            onKeyDown={runOnShortcut}
            maxLength={MAX_INSTRUCTION_CHARS}
            placeholder={t('nodes.write.placeholder')}
            aria-label={t('nodes.write.instruction')}
            className={`${NODE_TEXTAREA_CLASS_NAME} flex-1`}
            style={NODE_TEXTAREA_STYLE}
          />
        </div>
      </div>
      <SectionTitle>{t(getPickedDraftInfo(node).isEdited ? 'nodes.write.draftEdited' : 'nodes.write.draft')}</SectionTitle>
      <div className="shrink-0 px-[10px] py-[6px]">
        <div className={`group/prompt relative ${NODE_TEXT_FRAME_CLASS_NAME}`} style={{ height: getDraftHeight(getPickedDraft(node)) }}>
          <textarea
            ref={draftRef}
            value={shownDraft}
            onChange={event => draft.setText(event.target.value)}
            onBlur={draft.flush}
            onKeyDown={runOnShortcut}
            readOnly={isRunning}
            disabled={!hasDraft && !isRunning}
            maxLength={MAX_DRAFT_CHARS}
            aria-busy={isRunning}
            placeholder={t('nodes.write.draftEmpty')}
            aria-label={t('nodes.write.draft')}
            className={`${NODE_TEXTAREA_CLASS_NAME} flex-1 ${isRunning ? 'text-gray-400!' : ''}`}
            style={NODE_TEXTAREA_STYLE}
          />
          <CopyTextButton text={shownDraft} label={t('nodes.write.copy')} />
        </div>
      </div>
      {node.drafts.length > 1 && <DraftStrip count={node.drafts.length} picked={node.pickedDraft} onPick={pickedDraft => edits.update(id, { aiText: { pickedDraft } })} />}
      <NodeFooter note={reason && !showsRunNote ? <BlockedNote id={reasonId} reason={reason} short={!modelProblem && isInputWaiting ? t('nodes.run.inputsWaiting') : undefined} /> : <DraftNote id={id} data={data} view={view} />}>
        {hasUpstream && !isRunning && !hasFailed && <RunWithInputsButton disabled={isWaiting || Boolean(modelProblem)} onRun={() => runWithInputs(id)} />}
        {isRunning
          ? <StopButton hint={t('nodes.write.stopHint')} onStop={() => cancelRun(id)} />
          : (
            <NodeRunButton
              label={t('nodes.run.button')}
              reasonId={reason && !showsRunNote ? reasonId : undefined}
              isRunning={false}
              isStale={data.isStale}
              disabled={isWaiting || !canRun}
              onRun={() => run(id)}
            />
          )}
      </NodeFooter>
    </>
  );
};

export const AiTextNode = memo(({ id, data, selected }: NodeProps<FlowNode>) => {
  const { t } = useLocale();
  const menuItems = useNodeMenuItems(id, data);
  const { view } = data;
  if (view.kind !== 'aiText') return null;
  return (
    <NodeShell
      id={id}
      data={data}
      selected={selected}
      menuItems={menuItems}
      summary={getPickedDraft(view.node) || view.node.instruction || t('nodes.write.placeholder')}
    >
      <AiTextEditor id={id} data={data} view={view} />
    </NodeShell>
  );
});
AiTextNode.displayName = 'AiTextNode';
