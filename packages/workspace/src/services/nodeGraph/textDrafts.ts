import { DEFAULT_CANVAS_AGENT_MODEL_ID } from '../openRouterChatService';
import type { AiTextNode, TextDraftInfo } from './types';

export const MAX_DRAFTS = 10;
export const MAX_DRAFT_CHARS = 4_000;
export const MAX_INSTRUCTION_CHARS = 4_000;

type DraftFields = Pick<AiTextNode, 'drafts' | 'pickedDraft' | 'draftInfo'>;

export const createAiTextNode = (id: string, fields: Partial<Pick<AiTextNode, 'instruction' | 'llmModelId'>> = {}): AiTextNode => ({
  id, kind: 'aiText', instruction: '', llmModelId: DEFAULT_CANVAS_AGENT_MODEL_ID, drafts: [], pickedDraft: 0, ...fields,
});

export const trimToLimit = (text: string, limit: number): string => {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
};

export const getPickedDraft = ({ drafts, pickedDraft }: DraftFields): string | undefined => drafts[pickedDraft];

export const getPickedDraftInfo = ({ draftInfo, pickedDraft }: DraftFields): TextDraftInfo => draftInfo?.[pickedDraft] ?? {};

export const addDraft = <Node extends DraftFields>(node: Node, text: string, info: TextDraftInfo): Node => {
  const drafts = [...node.drafts, trimToLimit(text, MAX_DRAFT_CHARS)].slice(-MAX_DRAFTS);
  const draftInfo = [...node.drafts.map((_, index) => node.draftInfo?.[index] ?? {}), info].slice(-MAX_DRAFTS);
  return { ...node, drafts, draftInfo, pickedDraft: drafts.length - 1 };
};

const pickDraft = <Node extends DraftFields>(node: Node, index: number): Node => (
  index === node.pickedDraft || node.drafts[index] === undefined ? node : { ...node, pickedDraft: index }
);

const editPickedDraft = <Node extends DraftFields>(node: Node, text: string): Node => {
  const limited = trimToLimit(text, MAX_DRAFT_CHARS);
  const info = getPickedDraftInfo(node);
  if (getPickedDraft(node) === limited) return node;
  if (!info.isEdited || getPickedDraft(node) === undefined) return addDraft(node, limited, { ...info, isEdited: true });
  return { ...node, drafts: node.drafts.map((draft, index) => (index === node.pickedDraft ? limited : draft)) };
};

export type AiTextChanges = { instruction?: string; llmModelId?: string; pickedDraft?: number; draft?: string };

export const applyAiTextChanges = (node: AiTextNode, { instruction, llmModelId, pickedDraft, draft }: AiTextChanges): AiTextNode => {
  const limited = instruction === undefined ? node.instruction : trimToLimit(instruction, MAX_INSTRUCTION_CHARS);
  const modelId = llmModelId ?? node.llmModelId;
  const recast = limited === node.instruction && modelId === node.llmModelId ? node : { ...node, instruction: limited, llmModelId: modelId };
  const picked = pickedDraft === undefined ? recast : pickDraft(recast, pickedDraft);
  return draft === undefined ? picked : editPickedDraft(picked, draft);
};
