import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { formatMessage, type Translate } from '../../../../localization/index.mjs';
import type { PromptBarControl } from '../../components/promptBarControls';
import { KLING_V3_VIDEO_MODEL_ID, SEEDANCE_2_VIDEO_MODEL_ID } from '../../services/modelConfig';
import { getSeedanceVideoPickerModelId } from '../../services/seedanceVideoPicker';
import { createToolContext } from '../../test/fakeAgentHost';
import { submitVideoBarTool, videoAreasTool, videoBarTool } from '../../services/canvasAgent/tools/videoAreaTools';
import type { GenerationRunObserver } from '../useGeneration';
import type { CanvasImage, CanvasVideoPromptArea, CanvasVideoPromptBar } from '../../types';
import { getAllowedVideoPromptAreaRoles, getVideoPromptAreaProfiles } from '../../utils/videoPromptAreaEdits';
import type { NewVideoPromptBarDefaults } from '../../utils/videoPromptBarDefaults';
import { useCanvasAgentHost, type AgentVideoBars, type CanvasAgentHostInput } from '../useCanvasAgentHost';
import { useCanvasHistory, type AppState } from '../useCanvasHistory';

const englishT: Translate = (key, values) => formatMessage('en', key, values);
const SEEDANCE_PICKER_ID = getSeedanceVideoPickerModelId(SEEDANCE_2_VIDEO_MODEL_ID, 'standard');

const image = (id: string, x: number, y: number): CanvasImage => (
  { id, x, y, width: 100, height: 100, rotation: 0, mediaType: 'image' } as unknown as CanvasImage
);

const barDefaults: NewVideoPromptBarDefaults = {
  prompt: '',
  negativePrompt: '',
  modelId: SEEDANCE_2_VIDEO_MODEL_ID,
  seedance2Variant: 'reference',
  seedance2VolcengineModel: 'standard',
  seedance2AspectRatio: '16:9',
  seedance2Resolution: '720p',
  seedance2Duration: '5',
  seedance2GenerateAudio: false,
  seedance2CameraFixed: false,
};

const durationControl = (bar: CanvasVideoPromptBar, updateBar: Parameters<AgentVideoBars['buildControls']>[3]): PromptBarControl => ({
  id: `${bar.id}-duration-select`,
  ariaLabel: 'Select duration',
  options: [{ value: '5', label: '5s' }, { value: '10', label: '10s' }],
  value: bar.seedance2Duration,
  onChange: value => updateBar(bar.id, current => ({ ...current, seedance2Duration: value as CanvasVideoPromptBar['seedance2Duration'] })),
  disabled: false,
});

const videoBars = (overrides: Partial<AgentVideoBars> = {}): AgentVideoBars => ({
  canCreateAreas: true,
  modelOptions: [{ value: SEEDANCE_PICKER_ID, label: 'Seedance 2' }, { value: KLING_V3_VIDEO_MODEL_ID, label: 'Kling 3' }],
  newBarDefaults: () => barDefaults,
  buildControls: (bar, _membership, _mentions, updateBar) => [durationControl(bar, updateBar)],
  getSubmitError: () => null,
  submit: async () => {},
  ...overrides,
});

const area = (overrides: Partial<CanvasVideoPromptArea> = {}): CanvasVideoPromptArea => ({
  id: 'area-1', sequence: 1, label: 'Video prompt area 01', x: 0, y: 0, width: 600, height: 600, orderedMediaIds: [], promptBarId: null, ...overrides,
});

const setup = (initial: Partial<AppState> = {}, input: Partial<CanvasAgentHostInput> = {}) => {
  const rendered = renderHook(() => {
    const history = useCanvasHistory({ images: [image('a', 50, 50), image('b', 900, 900)], paths: [], notes: [], videoPromptAreas: [], videoPromptBars: [], ...initial });
    const host = useCanvasAgentHost({
      getCanvasDocument: history.getCanvasDocument,
      mutateCanvas: history.setState,
      undoCanvas: history.undo,
      prompt: '',
      setPrompt: () => {},
      apiProvider: 'fal',
      fal: { setFlux3KeyframeTimings: vi.fn() },
      selection: { replaceCanvasSelection: vi.fn(), setSeedanceReferenceOrderIds: vi.fn(), selectedImageIds: [], referenceImageIds: [], referenceVideoIds: [], referenceAudioIds: [], elementImageIds: [], primaryImageId: null, videoLastFrameImageId: null, sourceVideoId: null, sourceAudioId: null },
      falJobs: [],
      selectedModelId: 'model',
      modelControls: [],
      getModelOptions: () => [],
      onModeChange: () => {},
      generationReady: true,
      submitPromptBar: async () => {},
      deleteItems: () => {},
      ensureSelectionTool: vi.fn(),
      batchCapabilities: { batches: false, pickCsv: false },
      runInputs: { promptPrefix: '', boundingBoxes: undefined, negativePrompt: '', secondShotPrompt: '', referenceOrder: [], edit: null },
      t: englishT,
      locale: 'en',
      videoBars: videoBars(),
      ...input,
    } as unknown as CanvasAgentHostInput);
    return { history, host };
  });
  const run = async <T,>(work: () => T | Promise<T>) => {
    let pending: Promise<T> = Promise.resolve(undefined as T);
    act(() => { pending = Promise.resolve(work()); });
    let outcome: T | undefined;
    await act(async () => { outcome = await pending; });
    return outcome as T;
  };
  const state = () => rendered.result.current.history.getCanvasDocument().state;
  return { rendered, run, state, host: () => rendered.result.current.host };
};

describe('video area tools', () => {
  it('creates an area with a prompt bar around items in one undoable step', async () => {
    const { run, state, host, rendered } = setup();
    const { context } = createToolContext(host());
    const outcome = await run(() => videoAreasTool.run({ action: 'create', aroundItemIds: ['a'] }, context));
    expect(state().videoPromptAreas).toHaveLength(1);
    expect(state().videoPromptBars).toHaveLength(1);
    expect(state().videoPromptAreas[0]).toMatchObject({ orderedMediaIds: ['a'], promptBarId: state().videoPromptBars[0].id });
    expect(outcome.result).toMatchObject({ created: { members: [{ id: 'a' }], bar: { model: { label: 'Seedance 2' } } } });
    expect(outcome.card).toMatchObject({ kind: 'canvasEdit', action: 'videoArea' });
    act(() => { rendered.result.current.history.undo(); });
    expect(state().videoPromptAreas).toHaveLength(0);
    expect(state().videoPromptBars).toHaveLength(0);
  });

  it('refuses to create areas outside video mode and while the user is editing', async () => {
    const unavailable = setup({}, { videoBars: videoBars({ canCreateAreas: false }) });
    await expect(videoAreasTool.run({ action: 'create', rect: { x: 0, y: 0, width: 400, height: 400 } }, createToolContext(unavailable.host()).context))
      .rejects.toMatchObject({ code: 'areas_unavailable' });
    const busy = setup({}, { canvasBusy: true });
    await expect(videoAreasTool.run({ action: 'create', rect: { x: 0, y: 0, width: 400, height: 400 } }, createToolContext(busy.host()).context))
      .rejects.toMatchObject({ code: 'canvas_busy' });
  });

  it('moves an area with its bar, picks up the items now inside it, and sets its border colour by name', async () => {
    const bar: CanvasVideoPromptBar = { id: 'bar-1', assignedAreaId: 'area-1', x: 0, y: 0, width: 920, height: 190, ...barDefaults };
    const { run, state, host } = setup({ videoPromptAreas: [area({ orderedMediaIds: ['a'], promptBarId: 'bar-1' })], videoPromptBars: [bar] });
    const { context } = createToolContext(host());
    await run(() => videoAreasTool.run({ action: 'update', areaId: 'area-1', rect: { x: 700, y: 700, width: 600, height: 600 }, borderColor: 'Orange' }, context));
    expect(state().videoPromptAreas[0]).toMatchObject({ x: 700, orderedMediaIds: ['b'], borderColor: '#f97316' });
    expect(state().videoPromptBars[0].x).toBeGreaterThan(700);
    await expect(videoAreasTool.run({ action: 'update', areaId: 'area-1', borderColor: 'teal' }, context)).rejects.toMatchObject({ code: 'unknown_color' });
  });

  it('adds a bar once and removes it only after approval', async () => {
    const { run, state, host } = setup({ videoPromptAreas: [area({ orderedMediaIds: ['a'] })] });
    const declined = createToolContext(host(), 'denied');
    await run(() => videoAreasTool.run({ action: 'add_bar', areaId: 'area-1' }, declined.context));
    expect(state().videoPromptBars).toHaveLength(1);
    await expect(videoAreasTool.run({ action: 'add_bar', areaId: 'area-1' }, declined.context)).rejects.toMatchObject({ code: 'has_prompt_bar' });
    const kept = await run(() => videoAreasTool.run({ action: 'remove_bar', areaId: 'area-1' }, declined.context));
    expect(kept.denied).toBe(true);
    expect(declined.approvals[0]).toMatchObject({ tool: 'remove_video_bar', toolClass: 'destructive' });
    expect(state().videoPromptBars).toHaveLength(1);
    await run(() => videoAreasTool.run({ action: 'remove_bar', areaId: 'area-1' }, createToolContext(host()).context));
    expect(state().videoPromptBars).toHaveLength(0);
    expect(state().videoPromptAreas[0].promptBarId).toBeNull();
  });

  it('sets only the member roles the bar model accepts', async () => {
    const { run, state, host } = setup({ videoPromptAreas: [area({ orderedMediaIds: ['a'] })] });
    const profile = getVideoPromptAreaProfiles(state().videoPromptAreas, [])['area-1'];
    const allowed = getAllowedVideoPromptAreaRoles(image('a', 50, 50), profile);
    const refused = (['primary', 'reference', 'element', 'tail', 'sourceVideo', 'sourceAudio'] as const).find(role => !allowed.includes(role));
    const target = allowed.find(role => role !== state().videoPromptAreas[0].mediaRoles?.a) ?? allowed[0];
    const outcome = await run(() => videoAreasTool.run({ action: 'set_roles', areaId: 'area-1', roles: [{ id: 'a', role: target }, { id: 'b', role: target }] }, createToolContext(host()).context));
    expect(outcome.result).toMatchObject({ skipped: [{ id: 'b', reason: 'not_member' }] });
    expect(state().videoPromptAreas[0].mediaRoles?.a ?? target).toBe(target);
    if (refused) {
      const refusal = await run(() => videoAreasTool.run({ action: 'set_roles', areaId: 'area-1', roles: [{ id: 'a', role: refused }] }, createToolContext(host()).context));
      expect(refusal.result).toMatchObject({ changed: 0, skipped: [{ id: 'a', reason: 'role_not_allowed' }] });
    }
  });
});

describe('video bar tool', () => {
  const withBar = () => {
    const bar: CanvasVideoPromptBar = { id: 'bar-1', assignedAreaId: 'area-1', x: 0, y: 0, width: 920, height: 190, ...barDefaults, prompt: 'a calm sea' };
    return { videoPromptAreas: [area({ orderedMediaIds: ['a'], promptBarId: 'bar-1' })], videoPromptBars: [bar] };
  };

  it('reads the bar with its settings under short control ids', async () => {
    const { host } = setup(withBar());
    const outcome = await videoBarTool.run({ action: 'get', areaId: 'area-1' }, createToolContext(host()).context);
    expect(outcome.result).toMatchObject({
      model: { id: SEEDANCE_PICKER_ID, label: 'Seedance 2' },
      prompt: { text: 'a calm sea' },
      settings: [{ id: 'duration-select', value: '5' }],
      models: [{ value: SEEDANCE_PICKER_ID }, { value: KLING_V3_VIDEO_MODEL_ID }],
    });
  });

  it('changes model, settings and prompts in one undoable step and reports what it skipped', async () => {
    const { run, state, host, rendered } = setup(withBar());
    const outcome = await run(() => videoBarTool.run({
      action: 'set',
      areaId: 'area-1',
      settings: [{ control: 'duration-select', value: '10' }, { control: 'missing', value: 'x' }],
      prompt: 'a storm',
      negativePrompt: 'blur',
    }, createToolContext(host()).context));
    expect(state().videoPromptBars[0]).toMatchObject({ prompt: 'a storm', seedance2Duration: '10', negativePrompt: '' });
    expect(outcome.result).toMatchObject({ skipped: [{ field: 'missing', reason: 'unknown_control' }, { field: 'negativePrompt', reason: 'not_used_by_model' }] });
    expect(outcome.card).toMatchObject({ action: 'videoBar' });
    await run(() => videoBarTool.run({ action: 'set', areaId: 'area-1', modelId: KLING_V3_VIDEO_MODEL_ID, negativePrompt: 'blur' }, createToolContext(host()).context));
    expect(state().videoPromptBars[0]).toMatchObject({ modelId: KLING_V3_VIDEO_MODEL_ID, negativePrompt: 'blur' });
    act(() => { rendered.result.current.history.undo(); });
    act(() => { rendered.result.current.history.undo(); });
    expect(state().videoPromptBars[0]).toMatchObject({ prompt: 'a calm sea', seedance2Duration: '5', modelId: SEEDANCE_2_VIDEO_MODEL_ID });
  });

  it('shortens member lists so a crowded canvas stays within the result budget', async () => {
    const crowd = Array.from({ length: 200 }, (_, index) => image(`item-${String(index).padStart(3, '0')}-${'x'.repeat(30)}`, 10 + (index % 20) * 25, 10 + Math.floor(index / 20) * 25));
    const areas = Array.from({ length: 6 }, (_, index) => area({ id: `area-${index}`, sequence: index + 1, orderedMediaIds: crowd.map(item => item.id) }));
    const { host } = setup({ images: crowd, videoPromptAreas: areas });
    const outcome = await videoAreasTool.run({ action: 'list' }, createToolContext(host()).context);
    const result = outcome.result as { message?: string; areas: Array<{ memberCount: number; members: unknown[] }> };
    expect(JSON.stringify(result).length).toBeLessThan(15000);
    expect(result.areas[0].memberCount).toBe(200);
    expect(result.areas[0].members.length).toBeLessThan(40);
    expect(result.message).toMatch(/memberCount/);
  });

  it('rejects models the bar does not offer and shows codenames during a blind test', async () => {
    const mapping = new Map<string, string>();
    const { host } = setup(withBar(), { blindTestMapping: mapping });
    await expect(videoBarTool.run({ action: 'set', areaId: 'area-1', modelId: KLING_V3_VIDEO_MODEL_ID }, createToolContext(host()).context)).rejects.toMatchObject({ code: 'unknown_model' });
    const outcome = await videoBarTool.run({ action: 'get', areaId: 'area-1' }, createToolContext(host()).context);
    const result = outcome.result as { model: { id: string; label: string }; models: Array<{ value: string; label: string }> };
    expect(result.model).toEqual({ id: mapping.get(SEEDANCE_PICKER_ID), label: mapping.get(SEEDANCE_PICKER_ID) });
    expect(JSON.stringify(result)).not.toMatch(/Seedance|Kling|kling-video/);
  });
});

describe('submit video bar tool', () => {
  const withBar = (members: string[] = ['a']) => {
    const bar: CanvasVideoPromptBar = { id: 'bar-1', assignedAreaId: 'area-1', x: 0, y: 0, width: 920, height: 190, ...barDefaults, prompt: 'waves roll in' };
    return { videoPromptAreas: [area({ orderedMediaIds: members, promptBarId: 'bar-1' })], videoPromptBars: [bar] };
  };
  const queueingSubmit = () => vi.fn(async (_inputs: unknown, observer: GenerationRunObserver) => { observer.onJobQueued?.('job-1'); });

  it('asks with the bar model, prompt and members, then submits the bar inputs', async () => {
    const submit = queueingSubmit();
    const { run, host } = setup(withBar(), { videoBars: videoBars({ submit }) });
    const { context, approvals } = createToolContext(host());
    const outcome = await run(() => submitVideoBarTool.run({ areaId: 'area-1' }, context));
    expect(approvals[0]).toMatchObject({ tool: 'submit_video_bar', toolClass: 'paid', modelLabel: 'Seedance 2', mode: 'video', prompt: 'waves roll in', inputIds: ['a'] });
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ kind: 'video', prompt: 'waves roll in', modelId: SEEDANCE_2_VIDEO_MODEL_ID }), expect.anything());
    expect(outcome.result).toMatchObject({ status: 'submitted', jobId: 'job-1' });
  });

  it('spends nothing when declined or when the bar changes during approval', async () => {
    const submit = queueingSubmit();
    const { run, host, rendered } = setup(withBar(), { videoBars: videoBars({ submit }) });
    const declined = await run(() => submitVideoBarTool.run({ areaId: 'area-1' }, createToolContext(host(), 'denied').context));
    expect(declined.denied).toBe(true);
    const edited = createToolContext(host(), async () => {
      act(() => { rendered.result.current.history.setState(state => ({ ...state, videoPromptBars: state.videoPromptBars.map(bar => ({ ...bar, prompt: 'waves roll out' })) })); });
      return 'approved';
    });
    await expect(submitVideoBarTool.run({ areaId: 'area-1' }, edited.context)).rejects.toMatchObject({ code: 'inputs_changed' });
    expect(submit).not.toHaveBeenCalled();
  });

  it('refuses a bar the canvas would not let the user submit', async () => {
    const submit = queueingSubmit();
    const { host } = setup(withBar([]), { videoBars: videoBars({ submit }) });
    const { context, approvals } = createToolContext(host());
    await expect(submitVideoBarTool.run({ areaId: 'area-1' }, context)).rejects.toMatchObject({ code: 'not_ready' });
    expect(approvals).toHaveLength(0);
    const blocked = setup(withBar(), { videoBars: videoBars({ submit, getSubmitError: () => 'Add a source video.' }) });
    await expect(submitVideoBarTool.run({ areaId: 'area-1' }, createToolContext(blocked.host()).context)).rejects.toMatchObject({ code: 'not_ready', message: 'Add a source video.' });
  });
});
