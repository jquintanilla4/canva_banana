import { describe, expect, it } from 'vitest';
import { Tool } from '../../../types';
import { KREA_3_MODEL_ID } from '../../krea3Config';
import { SEEDVR_UPSCALER_MODEL_ID } from '../../modelConfig';
import { getPromptBarModelOptions } from '../../promptBarConfig';
import { SEEDANCE2_VOLCENGINE_MODEL_OPTIONS } from '../../volcengineModels';
import { getNodePorts, getRecipePorts, type NodePortSpec } from '../ports';
import type { NodeRecipe } from '../types';
import { IMAGE_CASES, RETIRED_VIDEO_CASES, VIDEO_CASES, type ModelCase } from './modelCases';

const recipeOf = ({ modelId, options }: Pick<ModelCase, 'modelId' | 'options'>, modelMode: NodeRecipe['modelMode'], provider: NodeRecipe['provider'] = 'fal'): NodeRecipe => ({
  provider, modelId, modelMode, prompt: '', options,
});

const describePort = ({ id, accepts, max, maxByType, required }: NodePortSpec): string => {
  const limits = Object.entries(maxByType ?? {});
  const sum = limits.reduce((count, [, limit]) => count + limit, 0);
  expect(accepts).toEqual(limits.length > 0 ? limits.map(([type]) => type) : accepts);
  const detail = limits.length > 0 ? `=${limits.map(([type, limit]) => `${type}${limit}`).join(',')}${max < sum ? `/${max}` : ''}` : '';
  return `${id}${required ? '!' : ''}${detail}`;
};

const describePorts = (ports: readonly NodePortSpec[]): string => ports.map(describePort).join(' ');

describe('node ports', () => {
  it.each(IMAGE_CASES)('$name', testCase => {
    expect(describePorts(getRecipePorts(recipeOf(testCase, 'image')))).toBe(testCase.ports);
  });

  it.each([...VIDEO_CASES, ...RETIRED_VIDEO_CASES])('$name', testCase => {
    expect(describePorts(getRecipePorts(recipeOf(testCase, 'video')))).toBe(testCase.ports);
  });

  it('has a row for every model in the pickers and every Volcengine channel', () => {
    const idsOf = (cases: readonly ModelCase[]) => [...new Set(cases.map(({ modelId }) => modelId))].sort();
    expect(idsOf(IMAGE_CASES)).toEqual(getPromptBarModelOptions('image').map(({ value }) => value).sort());
    expect(idsOf(VIDEO_CASES)).toEqual(getPromptBarModelOptions('video').map(({ value }) => value).sort());
    const channels = new Set(VIDEO_CASES.flatMap(({ options }) => options.seedance2VolcengineModel ?? []));
    expect([...channels].sort()).toEqual(SEEDANCE2_VOLCENGINE_MODEL_OPTIONS.map(({ value }) => value).sort());
  });

  it('takes one reference less while the saved markings travel as a reference', () => {
    const recipe = { ...recipeOf({ modelId: KREA_3_MODEL_ID, options: {} }, 'image'), extras: { editTool: Tool.ANNOTATE as const } };
    expect(describePorts(getRecipePorts(recipe))).toBe('prompt source references=image6');
  });

  it('gives Google, tool, text and media nodes their fixed ports', () => {
    expect(describePorts(getRecipePorts(recipeOf({ modelId: 'gemini', options: {} }, 'image', 'google')))).toBe('prompt source');
    expect(describePorts(getNodePorts({ id: 'a', kind: 'imageTool', tool: 'removeBackground' }))).toBe('source!');
    expect(describePorts(getNodePorts({ id: 'a', kind: 'imageTool', tool: 'upscale', recipe: recipeOf({ modelId: SEEDVR_UPSCALER_MODEL_ID, options: {} }, 'image') }))).toBe('source!');
    expect(describePorts(getNodePorts({ id: 'a', kind: 'aiText', instruction: '', llmModelId: '', drafts: [], pickedDraft: 0 }))).toBe('text pictures=image4');
    expect(getNodePorts({ id: 'a', kind: 'text', text: '' })).toEqual([]);
    expect(getNodePorts({ id: 'a', kind: 'media', itemId: null })).toEqual([]);
  });
});
