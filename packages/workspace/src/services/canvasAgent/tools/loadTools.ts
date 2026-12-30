import { arr, obj, str } from '@earendil-works/pi-schema';
import { AgentToolError, defineTool } from './defineTool';
import { LOAD_TOOLS_NAME, TOOL_GROUP_NAMES } from './toolGroups';

export type LoadToolsResult = { loaded: string[]; alreadyLoaded: string[]; tools: string[] };

export const createLoadToolsSpec = (load: (groups: readonly string[]) => LoadToolsResult) => defineTool({
  name: LOAD_TOOLS_NAME,
  toolClass: 'free',
  description: `Load groups of extra tools so you can call them; they stay loaded for the rest of this chat. Call it before using a tool that is not in your list. Groups: ${TOOL_GROUP_NAMES.join(', ')}.`,
  parameters: obj({
    groups: arr(str({ maxLength: 40 }), { minItems: 1, maxItems: TOOL_GROUP_NAMES.length, description: 'Group names to load.' }),
  }),
  run: ({ groups }) => {
    const unknown = groups.filter(group => !TOOL_GROUP_NAMES.includes(group));
    if (unknown.length > 0) throw new AgentToolError('unknown_group', 'Some groups do not exist. Nothing was loaded.', { unknown, validGroups: TOOL_GROUP_NAMES });
    return { result: load(groups) };
  },
});
