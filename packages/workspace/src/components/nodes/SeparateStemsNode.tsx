import { memo, useEffect, useLayoutEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useCommittedText } from '../../hooks/useCommittedText';
import { getMediaDurationSeconds } from '../../hooks/useItemTranscription';
import { useLocale } from '../../localization/LocaleProvider';
import type { GraphView } from '../../services/nodeGraph/deriveGraph';
import { getInputItem, type FlowNode } from '../../services/nodeGraph/flowElements';
import { getStemPromptHeight, getWiredStemTextHeight } from '../../services/nodeGraph/nodeMetrics';
import { resolveNodeInputs } from '../../services/nodeGraph/recipe';
import {
  applyStemControl,
  describeStemSeparationCost,
  describeStemSettings,
  isStemPromptRequired,
  isStemSeparationModelId,
  listStemControls,
  SEED_AUDIO_15_MAX_PROMPT_CHARS,
  STEM_SEPARATION_MODELS,
  type StemSeparationSettings,
} from '../../services/stemSeparationConfig';
import { NODE_TEXT_FRAME_CLASS_NAME, NODE_TEXTAREA_CLASS_NAME, NODE_TEXTAREA_STYLE } from '../PromptBarNodeBody';
import { PromptBarPicker } from '../PromptBarPicker';
import { PlainToolBody } from './GenerateNodeBody';
import { FieldLabel, SwitchField } from './NodeField';
import { MENU_FIELD_CLASS_NAME } from './NodeSettings';
import { NodeShell } from './NodeShell';
import { useNodeActions, useNodeViewData } from './NodeViewContext';
import { ToolLine, ToolRow } from './tools/ToolFields';
import { useNodeMenuItems } from './useNodeMenuItems';

const SWITCH_ON = 'on';

const withStemPrompt = (view: GraphView, nodeId: string, prompt: string): GraphView => {
  const target = view.nodes.find(candidate => candidate.id === nodeId);
  if (!target || target.kind !== 'separateStems' || target.node.kind !== 'separateStems' || target.node.settings.prompt === prompt) return view;
  return {
    ...view,
    nodes: view.nodes.map(candidate => (
      candidate.id === nodeId && candidate.kind === 'separateStems' && candidate.node.kind === 'separateStems'
        ? { ...candidate, node: { ...candidate.node, settings: { ...candidate.node.settings, prompt } } }
        : candidate
    )),
  };
};

const StemPromptBox = ({ id, settings, promptText, onPromptChange, onPromptFlush, wiredText, wiredSourceName }: {
  id: string;
  settings: StemSeparationSettings;
  promptText: string;
  onPromptChange: (value: string) => void;
  onPromptFlush: () => void;
  wiredText?: string;
  wiredSourceName?: string;
}) => {
  const { t } = useLocale();
  const { run } = useNodeActions();
  const isPromptWired = wiredSourceName !== undefined;
  const requiresPrompt = isStemPromptRequired(settings.modelId);
  const placeholder = t(
    isPromptWired
      ? 'nodes.prompt.add'
      : requiresPrompt
        ? 'nodes.stems.prompt.samAudio'
        : 'nodes.stems.prompt.seedAudio',
  );
  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      onPromptFlush();
      run(id);
    }
  };
  return (
    <div className="shrink-0 px-[10px] py-[6px]">
      <div className={NODE_TEXT_FRAME_CLASS_NAME}>
        {isPromptWired && (
          <div className="border-b border-[#252b34] bg-[#11141a]">
            <span className="block h-[18px] truncate px-[9px] text-[10.5px] leading-[18px] text-[#8a93a1]">
              {t('nodes.prompt.from', { name: wiredSourceName })}
            </span>
            {wiredText && (
              <div
                className="overflow-y-auto whitespace-pre-wrap px-[9px] pb-[6px] text-[11.5px] leading-[18px] text-gray-300"
                style={{ maxHeight: getWiredStemTextHeight(wiredText) }}
              >
                {wiredText}
              </div>
            )}
          </div>
        )}
        <textarea
          id={`${id}-prompt`}
          value={promptText}
          maxLength={SEED_AUDIO_15_MAX_PROMPT_CHARS}
          placeholder={placeholder}
          aria-label={t('nodes.stems.promptLabel')}
          onChange={event => onPromptChange(event.target.value)}
          onBlur={onPromptFlush}
          onKeyDown={handleKeyDown}
          className={NODE_TEXTAREA_CLASS_NAME}
          style={{ ...NODE_TEXTAREA_STYLE, height: getStemPromptHeight(settings.prompt, isPromptWired) }}
        />
      </div>
    </div>
  );
};

export const SeparateStemsNode = memo(({ id, data, selected }: NodeProps<FlowNode>) => {
  const { t } = useLocale();
  const { edits, editors } = useNodeActions();
  const { models, view: graphView, images } = useNodeViewData();
  const menuItems = useNodeMenuItems(id, data);
  const { view } = data;
  const stemSettings = view.kind === 'separateStems' && view.node.kind === 'separateStems' ? view.node.settings : undefined;
  const committedPrompt = stemSettings?.prompt ?? '';
  const promptDraft = useCommittedText(committedPrompt, next => {
    if (next !== committedPrompt) edits.updateStems(id, current => ({ ...current, prompt: next }));
  });
  const latestPrompt = useRef(promptDraft);
  useLayoutEffect(() => { latestPrompt.current = promptDraft; });
  useEffect(() => editors.register(id, { flush: () => latestPrompt.current.flush() }), [editors, id]);
  const liveView = useMemo(
    () => (graphView && stemSettings ? withStemPrompt(graphView, view.id, promptDraft.text) : undefined),
    [graphView, promptDraft.text, stemSettings, view.id],
  );
  if (!stemSettings) return null;
  const settings = stemSettings;
  const item = getInputItem(data);
  const duration = item && getMediaDurationSeconds(item);
  const promptWire = data.inputs.find(port => port.id === 'prompt')?.wires.find(wire => !wire.isMissing && !wire.isUnused);
  const wiredText = promptWire && graphView ? resolveNodeInputs(graphView, view.id, images).wiredText : undefined;
  const modelOptions = models.mapModels(STEM_SEPARATION_MODELS);
  const controls = listStemControls(settings);
  const summaryParts = [...describeStemSettings(settings, t)];
  const summary = summaryParts.join(' · ') || undefined;

  const updateControl = (controlId: string, value: string) => {
    edits.updateStems(id, current => {
      const result = applyStemControl(current, controlId, value);
      return result.ok ? result.settings : current;
    });
  };

  return (
    <NodeShell
      id={id}
      data={data}
      selected={selected}
      menuItems={menuItems}
      meta={data.modelName}
      summary={summary}
    >
      <ToolRow>
        <div className="min-w-0 flex-1" data-autofocus-within>
          <PromptBarPicker
            id={`${id}-model`}
            ariaLabel={t('nodes.stems.model')}
            options={modelOptions}
            value={settings.modelId}
            onChange={next => {
              if (isStemSeparationModelId(next) && next !== settings.modelId) {
                edits.updateStems(id, current => ({ ...current, modelId: next }));
              }
            }}
            disabled={false}
            leadingLabel={<FieldLabel>{t('nodes.stems.model')}</FieldLabel>}
            triggerClassName={MENU_FIELD_CLASS_NAME}
          />
        </div>
      </ToolRow>
      <StemPromptBox
        id={id}
        settings={settings}
        promptText={promptDraft.text}
        onPromptChange={promptDraft.setText}
        onPromptFlush={promptDraft.flush}
        wiredText={wiredText}
        wiredSourceName={promptWire?.name}
      />
      {controls.map(control => {
        const label = t(control.labelKey);
        const controlId = `${id}-${control.id}`;
        if (control.kind === 'switch') {
          return (
            <ToolRow key={control.id}>
              <div className="min-w-0 flex-1">
                <SwitchField
                  id={controlId}
                  label={label}
                  ariaLabel={label}
                  disabled={false}
                  isOn={control.value === SWITCH_ON}
                  onChange={isOn => updateControl(control.id, isOn ? SWITCH_ON : 'off')}
                />
              </div>
            </ToolRow>
          );
        }
        if (control.kind === 'select') {
          return (
            <ToolRow key={control.id}>
              <div className="min-w-0 flex-1">
                <PromptBarPicker
                  id={controlId}
                  ariaLabel={label}
                  options={control.options.map(option => ({ value: option.value, label: option.labelKey ? t(option.labelKey) : option.value }))}
                  value={control.value}
                  onChange={value => { if (value !== control.value) updateControl(control.id, value); }}
                  disabled={false}
                  leadingLabel={<FieldLabel>{label}</FieldLabel>}
                  triggerClassName={MENU_FIELD_CLASS_NAME}
                />
              </div>
            </ToolRow>
          );
        }
        return null;
      })}
      <ToolLine>{describeStemSeparationCost(settings, duration, t)}</ToolLine>
      <PlainToolBody id={id} data={data} runLabel={t('nodes.stems.run')} stopHint={t('nodes.stems.stopHint')} viewOverride={liveView} />
    </NodeShell>
  );
});
SeparateStemsNode.displayName = 'SeparateStemsNode';
