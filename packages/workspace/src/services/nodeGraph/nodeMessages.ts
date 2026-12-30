import type { MessageKey, Translate } from '../../../../localization/index.mjs';
import type { ConnectionRefusal } from './connections';
import type { NodeRunFailure } from './runRules';
import type { NodeInputPortId, NodePortType } from './types';

const TYPE_LABELS: Record<NodePortType, MessageKey> = {
  text: 'nodes.type.text',
  image: 'nodes.type.image',
  video: 'nodes.type.video',
  audio: 'nodes.type.audio',
};

const describePort = (port: NodeInputPortId, t: Translate): string => t(`nodes.port.${port}`);

export const describeRefusal = (refusal: ConnectionRefusal, t: Translate): string => {
  if (refusal.reason === 'input_conflict') {
    const [first, second] = refusal.ports;
    return t('nodes.blocked.input_conflict', { first: describePort(first, t), second: describePort(second, t) });
  }
  if (refusal.reason !== 'port_full') return t(`nodes.refused.${refusal.reason}`);
  const { limit, mediaType } = refusal;
  return mediaType
    ? t('nodes.refused.port_full_type', { limit, type: t(TYPE_LABELS[mediaType]) })
    : t('nodes.refused.port_full', { limit });
};

const MAX_LISTED_NAMES = 3;

export const listNames = (names: readonly string[], t: Translate): string => {
  const listed = names.slice(0, MAX_LISTED_NAMES).join(', ');
  return names.length > MAX_LISTED_NAMES ? t('nodes.names.more', { names: listed, more: names.length - MAX_LISTED_NAMES }) : listed;
};

export const describeRunFailure = (failure: NodeRunFailure, t: Translate): string => {
  switch (failure.code) {
    case 'settings': return failure.message;
    case 'input_missing':
    case 'input_waiting':
    case 'input_empty':
    case 'input_bypassed':
    case 'input_required':
    case 'video_required':
    case 'visual_required': return t(`nodes.blocked.${failure.code}`, { port: describePort(failure.port, t) });
    case 'text_too_long':
    case 'tool_size': return t(`nodes.blocked.${failure.code}`, { limit: failure.limit });
    case 'stem_duration_range': return t('nodes.blocked.stem_duration_range', { min: failure.min, max: failure.max });
    case 'input_conflict': return t('nodes.blocked.input_conflict', {
      first: describePort(failure.ports[0], t), second: describePort(failure.ports[1] ?? failure.ports[0], t),
    });
    case 'too_many_inputs': return failure.mediaType
      ? t('nodes.blocked.too_many_inputs_type', { port: describePort(failure.port, t), limit: failure.limit, type: t(TYPE_LABELS[failure.mediaType]) })
      : t('nodes.blocked.too_many_inputs', { port: describePort(failure.port, t), limit: failure.limit });
    default: return t(`nodes.blocked.${failure.code}`);
  }
};
