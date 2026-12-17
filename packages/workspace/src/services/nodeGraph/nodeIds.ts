const MEDIA_PREFIX = 'media:';
const GROUP_PREFIX = 'gen:';

export const mediaNodeId = (itemId: string): string => `${MEDIA_PREFIX}${itemId}`;
export const groupNodeId = (groupKey: string): string => `${GROUP_PREFIX}${groupKey}`;

export const groupKeyOfNodeId = (nodeId: string): string | undefined => (
  nodeId.startsWith(GROUP_PREFIX) ? nodeId.slice(GROUP_PREFIX.length) : undefined
);

export const isDerivedNodeId = (nodeId: string): boolean => (
  nodeId.startsWith(MEDIA_PREFIX) || nodeId.startsWith(GROUP_PREFIX)
);
