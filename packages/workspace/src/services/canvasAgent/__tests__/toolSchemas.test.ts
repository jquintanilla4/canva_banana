import { describe, expect, it } from 'vitest';
import type { AgentTool } from '@earendil-works/pi-agent-core';
import { fauxAssistantMessage, fauxToolCall, validateToolArguments, type JsonObject, type TranscriptContext } from '@earendil-works/pi-ai';
import { compile } from '@earendil-works/pi-schema';
import { DEFAULT_CANVAS_AGENT_MODEL_ID } from '../../openRouterChatService';
import { createFakeAgentHost, createToolContext, fakeCanvasItem } from '../../../test/fakeAgentHost';
import { createScriptedAgentStream, reply } from '../../../test/scriptedAgentStream';
import { getCanvasAgentModel } from '../agentModel';
import { createCanvasAgent } from '../createCanvasAgent';
import { canvasAgentToolSpecs } from '../tools';
import { arrangeItemsTool } from '../tools/arrangeTools';
import { toAgentTool, type CanvasAgentToolSpec } from '../tools/defineTool';
import { listItemsTool } from '../tools/inspectTools';
import { createLoadToolsSpec } from '../tools/loadTools';
import { viewItemsTool } from '../tools/visionTools';

const loadToolsSpec = createLoadToolsSpec(() => ({ loaded: [], alreadyLoaded: [], tools: [] })) as unknown as CanvasAgentToolSpec;
const allToolSpecs: readonly CanvasAgentToolSpec[] = [...canvasAgentToolSpecs, loadToolsSpec];

const collectObjects = (node: unknown, path = '$', found: Array<{ path: string; schema: Record<string, unknown> }> = []) => {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) {
    node.forEach((item, index) => collectObjects(item, `${path}[${index}]`, found));
    return found;
  }
  const record = node as Record<string, unknown>;
  if (record.type === 'object') found.push({ path, schema: record });
  for (const [key, value] of Object.entries(record)) {
    if (key === 'properties' && value && typeof value === 'object') {
      for (const [propName, propSchema] of Object.entries(value as Record<string, unknown>)) {
        collectObjects(propSchema, `${path}.properties.${propName}`, found);
      }
      continue;
    }
    if (key === 'items' || key === 'anyOf' || key === 'oneOf' || key === 'allOf') {
      collectObjects(value, `${path}.${key}`, found);
    }
  }
  return found;
};

const hasConstAnyOf = (node: unknown): boolean => {
  if (!node || typeof node !== 'object') return false;
  if (Array.isArray(node)) return node.some(hasConstAnyOf);
  const record = node as Record<string, unknown>;
  if (Array.isArray(record.anyOf) && record.anyOf.some(branch => Boolean(branch && typeof branch === 'object' && 'const' in branch))) {
    return true;
  }
  return Object.values(record).some(hasConstAnyOf);
};

const specByName = (name: string) => {
  const spec = allToolSpecs.find(candidate => candidate.name === name);
  if (!spec) throw new Error(`Missing tool spec ${name}`);
  return spec;
};

const validateArgs = (spec: CanvasAgentToolSpec, args: JsonObject) => validateToolArguments(
  { name: spec.name, description: spec.description, parameters: spec.parameters },
  { type: 'toolCall', id: 'call-1', name: spec.name, arguments: args },
);

const toolResultText = (context: TranscriptContext | undefined, name: string) => context?.messages
  .filter(message => message.role === 'toolResult' && message.toolName === name)
  .map(message => (message.role === 'toolResult' ? message.content.map(part => (part.type === 'text' ? part.text : '')).join('') : ''));

describe('canvas agent pi-schema tool schemas', () => {
  it('compiles every tool schema cleanly, closes all object nodes, and uses compact enums', () => {
    for (const spec of allToolSpecs) {
      expect(() => compile(spec.parameters, { coerce: true }), spec.name).not.toThrow();
      const objects = collectObjects(spec.parameters);
      expect(objects.length, spec.name).toBeGreaterThan(0);
      for (const { path, schema } of objects) {
        expect(schema.additionalProperties, `${spec.name} at ${path}`).toBe(false);
      }
      expect(hasConstAnyOf(spec.parameters), spec.name).toBe(false);
    }
  });

  it('rejects unexpected extra keys on every tool schema', () => {
    for (const spec of allToolSpecs) {
      expect(
        () => validateArgs(spec, { __unexpected__: 'value' }),
        spec.name,
      ).toThrow(/__unexpected__: unknown field/);
    }
  });

  it('validates camera_settings, edit_svg_layers, edit_nodes, draw_strokes, and set_view_options edge cases', () => {
    const camera = specByName('camera_settings');
    expect(validateArgs(camera, { cameraId: 'red-v-raptor' })).toEqual({ cameraId: 'red-v-raptor' });
    expect(validateArgs(camera, { cameraId: null, lensId: null })).toEqual({ cameraId: null, lensId: null });
    expect(() => validateArgs(camera, { cameraId: 'not-a-camera' })).toThrow(/cameraId/);
    expect(() => validateArgs(camera, { camera: 'red-v-raptor' })).toThrow(/camera: unknown field/);

    const svg = specByName('edit_svg_layers');
    expect(validateArgs(svg, { id: 'svg-1', revision: 1, edits: [{ id: 2, text: 'Hello' }] }))
      .toEqual({ id: 'svg-1', revision: 1, edits: [{ id: 2, text: 'Hello' }] });
    expect(() => validateArgs(svg, { id: 'svg-1', revision: 1, edits: [{ id: 2 }] })).toThrow(/at least 2/);
    expect(() => validateArgs(svg, { id: 'svg-1', revision: 1, edits: [{ id: 2, text: 'Hello', extra: true }] })).toThrow(/extra: unknown field/);

    const editNodes = specByName('edit_nodes');
    expect(validateArgs(editNodes, { action: 'set', nodeId: 'n1', camera: null })).toEqual({ action: 'set', nodeId: 'n1', camera: null });
    expect(validateArgs(editNodes, { action: 'set', nodeId: 'n1', camera: { cameraId: 'red-v-raptor' } }))
      .toEqual({ action: 'set', nodeId: 'n1', camera: { cameraId: 'red-v-raptor' } });
    expect(() => validateArgs(editNodes, { action: 'set', nodeId: 'n1', camera: { bogus: 1 } })).toThrow(/bogus: unknown field/);
    expect(() => validateArgs(editNodes, { action: 'move', positions: [{ nodeId: 'n1', x: 0, y: 0, z: 1 }] })).toThrow(/z: unknown field/);

    const drawStrokes = specByName('draw_strokes');
    expect(() => validateArgs(drawStrokes, { itemId: 'img-1', strokes: [{ shape: 'ellipse', area: { left: 0, top: 0, width: 0.5, height: 0.5, extra: 1 } }] }))
      .toThrow(/extra: unknown field/);

    const viewOptions = specByName('set_view_options');
    expect(validateArgs(viewOptions, { metadataOverlay: true })).toEqual({ metadataOverlay: true });
    expect(() => validateArgs(viewOptions, { unknownOption: true })).toThrow(/unknownOption: unknown field/);
  });

  it('rejects a typo key before executing the tool so the agent can retry with the right arguments', async () => {
    const { host } = createFakeAgentHost({ items: [fakeCanvasItem('img-1', { prompt: 'A fox' })] });
    const createContext = (toolCallId: string, signal?: AbortSignal) => ({
      ...createToolContext(host).context,
      toolCallId,
      signal,
    });
    const listTool = toAgentTool(listItemsTool, createContext) as unknown as AgentTool;
    const viewTool = toAgentTool(viewItemsTool, createContext) as unknown as AgentTool;
    const arrangeTool = toAgentTool(arrangeItemsTool, createContext) as unknown as AgentTool;
    const executed: string[] = [];
    const trackedViewTool: AgentTool = {
      ...viewTool,
      execute: async (...args) => {
        executed.push('view_items');
        return viewTool.execute(...args);
      },
    };

    const script = createScriptedAgentStream();
    const { agent } = createCanvasAgent({
      model: getCanvasAgentModel(DEFAULT_CANVAS_AGENT_MODEL_ID),
      streamFn: script.streamFn,
      coreTools: [listTool, trackedViewTool, arrangeTool],
      groupTools: {},
    });

    script.queue(
      fauxAssistantMessage([fauxToolCall('list_items', { limit: 5, extraKey: true }, { id: 'call-1' })], { stopReason: 'toolUse' }),
      fauxAssistantMessage([fauxToolCall('list_items', { limit: 5 }, { id: 'call-2' })], { stopReason: 'toolUse' }),
      fauxAssistantMessage([fauxToolCall('view_items', { itemId: 'img-1' }, { id: 'call-3' })], { stopReason: 'toolUse' }),
      fauxAssistantMessage([fauxToolCall('view_items', { ids: ['img-1'] }, { id: 'call-4' })], { stopReason: 'toolUse' }),
      fauxAssistantMessage([fauxToolCall('arrange_items', { by: '"recency"' }, { id: 'call-5' })], { stopReason: 'toolUse' }),
      reply('All done.'),
    );

    await agent.prompt('Inspect and tidy the canvas.');

    expect(toolResultText(script.calls[1], 'list_items')?.[0]).toContain('extraKey: unknown field');
    expect(toolResultText(script.calls[2], 'list_items')?.[1]).toContain('"total":1');
    expect(toolResultText(script.calls[3], 'view_items')?.[0]).toContain('itemId: unknown field');
    expect(toolResultText(script.calls[3], 'view_items')?.[0]).toContain('ids: missing');
    expect(executed).toEqual(['view_items']);
    expect(toolResultText(script.calls[4], 'view_items')?.[1]).toContain('"id":"img-1"');
    expect(toolResultText(script.calls[5], 'arrange_items')?.[0]).toContain('"moved":');
  });
});
