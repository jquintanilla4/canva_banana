import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import { useCommittedText } from '../../hooks/useCommittedText';
import { GOOGLE_PICKER_ID, withGoogleModel } from '../../hooks/useNodeModels';
import { useNodeSettingControls } from '../../hooks/useNodeSettingControls';
import { useStableValue } from '../../hooks/useStableValue';
import { useLocale } from '../../localization/LocaleProvider';
import { renderUiMessage } from '../../localization/uiMessage';
import { localizeModelStatus } from '../../localization/modelUiCopy';
import { getHappyWanAction, HAPPY_WAN_SUBMIT_LABELS, isHappyWanVideoModel, resolveHappyWanSettings } from '../../services/happyWanConfig';
import { findRunBlock, hasUpstreamRun } from '../../services/nodeGraph/chainPlan';
import type { GraphNodeView, GraphView, ProducingNodeView } from '../../services/nodeGraph/deriveGraph';
import type { FlowNodeData } from '../../services/nodeGraph/flowElements';
import { getMisplacedDrawings } from '../../services/nodeGraph/drawings';
import { listMentionOptions } from '../../services/nodeGraph/mentions';
import { getExtraPromptFields, type NodeControlsContext } from '../../services/nodeGraph/nodeControls';
import { describeRunFailure } from '../../services/nodeGraph/nodeMessages';
import { buildNodeRunInputs, resolveNodeInputs } from '../../services/nodeGraph/recipe';
import { getControlError, getSourceDimensions, mergeSettings, withPrompt } from '../../services/nodeGraph/recipeSettings';
import { withNodeRecipe, type ImageToolKind, type NodeRecipe } from '../../services/nodeGraph/types';
import { PromptBar } from '../PromptBar';
import { scrubPromptBarControl } from '../promptBarControls';
import { CopyTextButton } from './CopyTextButton';
import { NodeChips } from './NodeChips';
import { NodeDrawingNotice } from './NodeDrawingNotice';
import { describeMedia, describeToolResult } from '../../services/nodeGraph/nodePresentation';
import { BlockedNote, InterruptedNote, NodeFooter } from './NodeFooter';
import { NodeResults } from './NodeResults';
import { NodeRunButton, RunWithInputsButton, StopButton } from './NodeRunButton';
import { NodeSettingsEngine } from './NodeSettingsEngine';
import { useIsEditedNode, useNodeActions, useNodeViewData } from './NodeViewContext';

const replaceRecipe = (view: ProducingNodeView, recipe: NodeRecipe): GraphNodeView => {
  const { node } = view;
  return { ...view, node: withNodeRecipe(node, recipe) };
};

const withRecipe = (view: GraphView, nodeId: string, recipe: NodeRecipe): GraphView => ({
  ...view,
  nodes: view.nodes.map(node => (
    node.id === nodeId && (node.kind === 'generate' || node.kind === 'imageTool') ? replaceRecipe(node, recipe) : node
  )),
});

const EMPTY_VIEW: GraphView = { nodes: [], edges: [], runEdges: [], positions: {}, sizes: {}, openNodeIds: new Set(), nodeIdByItemId: new Map(), groups: [] };

const RunNote = ({ id, data: { run, runPosition, view, pickedItem } }: { id: string; data: FlowNodeData }) => {
  const { t } = useLocale();
  const { models } = useNodeViewData();
  if (run?.status === 'failed') {
    const message = models.scrub(renderUiMessage(run.message, t));
    return <span className="text-red-300" title={message}>{message}</span>;
  }
  if (run?.status === 'interrupted') return <InterruptedNote id={id} />;
  if (view.kind === 'imageTool' && run?.status === 'running') return null;
  if (view.kind === 'transcribe') return null;
  if (view.kind === 'mediaTool') return run?.status === 'running' ? null : <>{describeToolResult(pickedItem) ?? t('nodes.runs.none')}</>;
  const size = view.kind === 'imageTool' && (runPosition?.total ?? 0) < 2 ? describeMedia(pickedItem) : undefined;
  return <>{size ?? (runPosition ? t('nodes.runs.position', { index: runPosition.index, total: runPosition.total }) : t('nodes.runs.none'))}</>;
};

const isWaiting = ({ run }: FlowNodeData): boolean => run?.status === 'waiting';
const isRunning = ({ run }: FlowNodeData): boolean => run?.status === 'running';
const wasCutOff = ({ run }: FlowNodeData): boolean => run?.status === 'interrupted';

const RunInputs = ({ id, data, view }: { id: string; data: FlowNodeData; view: GraphView }) => {
  const { runWithInputs } = useNodeActions();
  return hasUpstreamRun(view, data.view.id) ? <RunWithInputsButton disabled={isRunning(data) || isWaiting(data)} onRun={() => runWithInputs(id)} /> : null;
};

const WiredText = ({ name, text = '' }: { name: string; text?: string }) => {
  const { t } = useLocale();
  return (
    <div className="shrink-0 border-b border-[#2b313b] bg-white/[0.03] pr-[30px] pt-[5px]" data-testid="node-wired-text">
      <p className="h-[18px] truncate px-[9px] text-[11px] leading-[15px] text-[#8a93a1]">{t('nodes.prompt.from', { name })}</p>
      {text.trim() && <p className="mb-[6px] line-clamp-3 whitespace-pre-wrap break-words px-[9px] text-[12px] leading-[18px] text-gray-300">{text}</p>}
    </div>
  );
};

type RecipeEditorProps = { id: string; data: FlowNodeData; nodeId: string; recipe: NodeRecipe; tool?: ImageToolKind };

const RecipeEditor = ({ id, data, nodeId, recipe, tool }: RecipeEditorProps) => {
  const { locale, t } = useLocale();
  const { changeMode, edits, editors, editedNode, run } = useNodeActions();
  const { view: currentView, images, models } = useNodeViewData();
  const graphView = currentView ?? EMPTY_VIEW;

  const setOption = useCallback((key: 'negativePrompt' | 'klingV3MultiPrompt' | 'aspectRatioSelection', value: string) => edits.updateRecipe(id, current => (
    current.options[key] === value ? current : { ...current, options: { ...current.options, [key]: value } }
  )), [edits, id]);
  const prompt = useCommittedText(recipe.prompt, text => edits.updateRecipe(id, current => withPrompt(current, text)));
  const negativePrompt = useCommittedText(recipe.options.negativePrompt ?? '', text => setOption('negativePrompt', text));
  const secondShot = useCommittedText(recipe.options.klingV3MultiPrompt ?? '', text => setOption('klingV3MultiPrompt', text));

  const shownRecipe = useMemo(() => withPrompt(recipe, prompt.text), [prompt.text, recipe]);
  const shownView = useMemo(() => withRecipe(graphView, nodeId, shownRecipe), [graphView, nodeId, shownRecipe]);
  const inputs = useMemo(() => resolveNodeInputs(shownView, nodeId, images), [images, nodeId, shownView]);
  const plan = useMemo(() => buildNodeRunInputs(shownView, nodeId, images), [images, nodeId, shownView]);
  const runBlock = useMemo(() => findRunBlock(plan, { view: shownView, images }, nodeId), [images, nodeId, plan, shownView]);
  const ids = useStableValue(inputs.ids);
  const ideogram46SourceDimensions = useStableValue(getSourceDimensions(images, ids.primaryImageId));
  const promptText = inputs.promptText ?? prompt.text;
  const source = images.find(item => item.id === ids.primaryImageId);
  const misplaced = tool ? [] : getMisplacedDrawings(recipe, source);
  const mentionOptions = useStableValue(useMemo(() => listMentionOptions(recipe, promptText, ids), [ids, promptText, recipe]));
  const { tokenHubSeedanceEnabled } = models;

  const context = useMemo<NodeControlsContext>(
    () => ({ recipe, tool, prompt: promptText, ids, tokenHubSeedanceEnabled, ideogram46SourceDimensions }),
    [ideogram46SourceDimensions, ids, promptText, recipe, tokenHubSeedanceEnabled, tool],
  );
  const settings = useNodeSettingControls({
    context,
    isEdited: useIsEditedNode(id),
    onEditStart: useCallback(() => editedNode.set(id), [editedNode, id]),
    onAspectRatioChange: useCallback((value: string) => setOption('aspectRatioSelection', value), [setOption]),
  });
  const saveSettings = useCallback((next: NodeRecipe) => edits.updateRecipe(id, current => mergeSettings(current, next)), [edits, id]);

  const controls = useMemo(() => (
    models.isBlind ? settings.controls.map(control => scrubPromptBarControl(control, text => models.scrub(text, data.modelName), t)) : settings.controls
  ), [data.modelName, models, settings.controls, t]);
  const controlError = models.isKeyMissing(recipe) ? t('nodes.blocked.no_key') : getControlError(controls);
  const shownError = controlError && (locale === 'en' ? controlError : localizeModelStatus(controlError, t));
  const { secondShot: showsSecondShot, negative: showsNegative } = getExtraPromptFields(recipe, settings.controlsInput);

  const latest = useRef({ prompt, negativePrompt, secondShot, settings, shownError });
  useLayoutEffect(() => { latest.current = { prompt, negativePrompt, secondShot, settings, shownError }; });
  useEffect(() => editors.register(id, {
    flush: () => {
      const { prompt: first, negativePrompt: second, secondShot: third, settings: fourth } = latest.current;
      [first, second, third, fourth].forEach(draft => draft.flush());
    },
    getError: () => latest.current.shownError,
  }), [editors, id]);

  const handleModelChange = (pickerId: string) => {
    if (tool) edits.updateRecipe(id, current => models.createToolRecipe(tool, pickerId, current.options) ?? current);
    else if (pickerId === GOOGLE_PICKER_ID) edits.updateRecipe(id, withGoogleModel);
    else settings.pickModel(pickerId);
  };

  const promptWire = data.inputs.find(port => port.id === 'prompt')?.wires.find(wire => !wire.isUnused && !wire.isMissing);
  const hasPrompt = data.inputs.some(port => port.id === 'prompt' && !port.isParked);
  const happyWanAction = isHappyWanVideoModel(recipe.modelId)
    ? getHappyWanAction(promptText, Boolean(ids.sourceVideoId), resolveHappyWanSettings(shownRecipe.options.happyWan).action)
    : 'generate';
  const runLabel = t(happyWanAction === 'generate' ? 'nodes.run.button' : HAPPY_WAN_SUBMIT_LABELS[happyWanAction]);
  const failureReason = runBlock && describeRunFailure(runBlock, t);

  return (
    <>
      {settings.needsEngine && (
        <NodeSettingsEngine
          recipe={recipe}
          prompt={promptText}
          ids={ids}
          tokenHubSeedanceEnabled={tokenHubSeedanceEnabled}
          ideogram46SourceDimensions={ideogram46SourceDimensions}
          onChange={saveSettings}
          onUpdate={settings.onEngineUpdate}
        />
      )}
      <PromptBar
        layout="node"
        idPrefix={`node-${id}-`}
        prompt={prompt.text}
        hidesPrompt={!hasPrompt}
        onPromptChange={prompt.setText}
        onPromptBlur={prompt.flush}
        promptAccessory={<CopyTextButton text={promptText} />}
        nodeParts={{
          promptNote: promptWire && (
            <WiredText name={promptWire.name} text={inputs.wiredText} />
          ),
          drawings: !tool && (
            <>
              <NodeChips id={id} recipe={recipe} hasSource={source !== undefined} />
              {misplaced.length > 0 && <NodeDrawingNotice id={id} kinds={misplaced} source={source} />}
            </>
          ),
          results: <NodeResults id={id} data={data} />,
          runNote: <RunNote id={id} data={data} />,
          runWithInputs: <RunInputs id={id} data={data} view={graphView} />,
          shortReason: runBlock?.code === 'input_waiting' && hasUpstreamRun(graphView, nodeId) ? t('nodes.run.inputsWaiting') : undefined,
          isStale: data.isStale,
          isReasonShown: wasCutOff(data) || (misplaced.length > 0 && controlError === undefined),
        }}
        onSubmit={() => run(id)}
        isLoading={isRunning(data)}
        inputDisabled={false}
        submitDisabled={isWaiting(data) || runBlock !== undefined || controlError !== undefined}
        submitLabel={runLabel}
        submitDisabledReason={controlError ?? failureReason}
        modelOptions={tool ? models.listToolModels(tool, recipe, data.modelName) : models.list(recipe, data.modelName)}
        selectedModel={models.getSelectedId(recipe)}
        onModelChange={handleModelChange}
        modelSelectDisabled={isRunning(data) && tool !== undefined}
        modelMode={recipe.modelMode}
        onModelModeChange={mode => changeMode(id, mode)}
        showModeSwitch={false}
        modelControls={controls}
        promptPlaceholder={t(promptWire ? 'nodes.prompt.add' : recipe.modelMode === 'video' ? 'nodes.prompt.video' : 'nodes.prompt.image')}
        klingSuggestionsEnabled={mentionOptions.length > 0}
        klingReferenceCount={mentionOptions.length}
        klingSuggestionOptions={mentionOptions}
        showNegativePrompt={showsNegative}
        negativePrompt={negativePrompt.text}
        onNegativePromptChange={negativePrompt.setText}
        negativePromptPlaceholder={t('prompt.avoid')}
        showMultiPrompt={showsSecondShot}
        multiPrompt={secondShot.text}
        onMultiPromptChange={secondShot.setText}
        multiPromptPlaceholder={t('prompt.secondShot')}
      />
    </>
  );
};

type PlainToolBodyProps = { id: string; data: FlowNodeData; runLabel?: string; stopHint?: string; viewOverride?: GraphView };

export const PlainToolBody = ({ id, data, runLabel, stopHint, viewOverride }: PlainToolBodyProps) => {
  const { t } = useLocale();
  const { cancelRun, run } = useNodeActions();
  const { view, images } = useNodeViewData();
  const resolvedView = viewOverride ?? view;
  const isStoppable = stopHint !== undefined && isRunning(data);
  const reasonId = useId();
  const runBlock = useMemo(() => (
    resolvedView ? findRunBlock(buildNodeRunInputs(resolvedView, data.view.id, images), { view: resolvedView, images }, data.view.id) : undefined
  ), [data.view.id, images, resolvedView]);
  const reason = runBlock && !isRunning(data) ? describeRunFailure(runBlock, t) : undefined;
  const isInputWaiting = runBlock?.code === 'input_waiting' && resolvedView !== null && hasUpstreamRun(resolvedView, data.view.id);
  return (
    <>
      {data.view.kind !== 'transcribe' && <NodeResults id={id} data={data} />}
      <NodeFooter note={reason && !wasCutOff(data) ? <BlockedNote id={reasonId} reason={reason} short={isInputWaiting ? t('nodes.run.inputsWaiting') : undefined} /> : <><RunNote id={id} data={data} />{reason && <span id={reasonId} className="sr-only">{reason}</span>}</>}>
        {resolvedView && <RunInputs id={id} data={data} view={resolvedView} />}
        {isStoppable
          ? <StopButton hint={stopHint} onStop={() => cancelRun(id)} />
          : (
            <NodeRunButton
              label={runLabel ?? t('nodes.run.button')}
              reasonId={reason ? reasonId : undefined}
              isRunning={isRunning(data)}
              isStale={data.isStale}
              disabled={isRunning(data) || isWaiting(data) || resolvedView === null || runBlock !== undefined}
              onRun={() => run(id)}
            />
          )}
      </NodeFooter>
    </>
  );
};

export const GenerateNodeBody = ({ id, data }: { id: string; data: FlowNodeData }) => {
  const { view } = data;
  if (view.kind !== 'generate' && view.kind !== 'imageTool') return null;
  if (view.node.recipe) return <RecipeEditor id={id} data={data} nodeId={view.id} recipe={view.node.recipe} tool={view.node.kind === 'imageTool' ? view.node.tool : undefined} />;
  return <PlainToolBody id={id} data={data} />;
};
