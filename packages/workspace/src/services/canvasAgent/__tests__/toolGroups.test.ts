import { describe, expect, it } from 'vitest';
import { canvasAgentToolSpecs } from '../tools';
import { CORE_TOOL_NAMES, groupOfTool, groupsFromEntries, partitionTools, TOOL_GROUPS } from '../tools/toolGroups';
import type { ChatTranscriptEntry } from '../transcriptTypes';

const specNames = canvasAgentToolSpecs.map(spec => spec.name);
const schemaSize = (names: readonly string[]) => JSON.stringify(canvasAgentToolSpecs
  .filter(spec => names.includes(spec.name))
  .map(spec => ({ name: spec.name, description: spec.description, parameters: spec.parameters }))).length;

const toolEntry = (name: string, args = '{}', status: 'done' | 'error' = 'done'): ChatTranscriptEntry => ({ kind: 'tool', id: name, turnId: 't', name, args, status });

describe('tool groups', () => {
  it('puts every registered tool in the core set or exactly one group', () => {
    const grouped = TOOL_GROUPS.flatMap(group => group.tools);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect(grouped.filter(name => CORE_TOOL_NAMES.includes(name))).toEqual([]);
    expect([...CORE_TOOL_NAMES, ...grouped].sort()).toEqual([...specNames].sort());
  });

  it('keeps the always-sent core set small', () => {
    expect(schemaSize(CORE_TOOL_NAMES)).toBeLessThan(10_000);
    expect(schemaSize(CORE_TOOL_NAMES)).toBeLessThan(schemaSize(specNames) / 2);
  });

  it('splits tools into core and groups', () => {
    const { coreTools, groupTools } = partitionTools(specNames.map(name => ({ name })));
    expect(coreTools.map(tool => tool.name)).toEqual(specNames.filter(name => CORE_TOOL_NAMES.includes(name)));
    expect(groupTools.csv.map(tool => tool.name)).toContain('start_csv_batch');
    expect(groupOfTool('generate_image')).toBeUndefined();
  });

  it('offers the node tools as one group of a limited size', () => {
    expect(TOOL_GROUPS.find(({ name }) => name === 'nodes')?.tools).toEqual(['node_graph', 'edit_nodes', 'remove_nodes', 'run_node', 'workflows']);
    const schemas = JSON.stringify(canvasAgentToolSpecs.filter(({ name }) => groupOfTool(name) === 'nodes'));
    expect(schemas.length).toBeLessThan(13_500);
    expect(groupsFromEntries([toolEntry('run_node')])).toEqual(['nodes']);
  });

  it('works out loaded groups from a saved conversation', () => {
    expect(groupsFromEntries([
      toolEntry('generate_image'),
      toolEntry('read_debug_log'),
      toolEntry('load_tools', JSON.stringify({ groups: ['csv', 'bogus'] })),
      toolEntry('load_tools', JSON.stringify({ groups: ['captions'] }), 'error'),
      toolEntry('load_tools', 'not json'),
      { kind: 'user', id: 'u', text: 'hi' },
    ])).toEqual(['csv', 'debug_log']);
  });
});
