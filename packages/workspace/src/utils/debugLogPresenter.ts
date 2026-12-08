import type { DebugLogEntry } from '../services/debugLog';

export interface FalMediaFile {
  kind: 'image' | 'video';
  url: string;
}

export interface PresentedDebugLogEntry {
  entry: DebugLogEntry;
  json: string;
  searchText: string;
  files: FalMediaFile[];
  generationId?: string;
  insertionIndex: number;
}

const readOutputUrl = (value: unknown): string | undefined => {
  const candidate = typeof value === 'object' && value !== null && 'url' in value
    ? value.url
    : value;
  if (typeof candidate !== 'string' || !/^https?:\/\//i.test(candidate) || [...candidate].some(character => character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127)) {
    return undefined;
  }
  try {
    const url = new URL(candidate);
    return url.hostname && (url.protocol === 'https:' || url.protocol === 'http:') ? candidate : undefined;
  } catch {
    return undefined;
  }
};

export const getFalMediaFiles = (entry: DebugLogEntry): FalMediaFile[] => {
  if (entry.source !== 'fal' || entry.direction !== 'inbound' || entry.message !== 'Result received') {
    return [];
  }
  const payload = entry.data?.data;
  if (typeof payload !== 'object' || payload === null) return [];
  const files: FalMediaFile[] = [];
  const addFile = (kind: FalMediaFile['kind'], value: unknown) => {
    const url = readOutputUrl(value);
    if (url) files.push({ kind, url });
  };
  if ('images' in payload && Array.isArray(payload.images)) {
    payload.images.forEach(value => addFile('image', value));
  }
  if ('image' in payload) addFile('image', payload.image);
  if ('video' in payload) addFile('video', payload.video);
  return files;
};

export const presentDebugLogEntries = (entries: DebugLogEntry[]): PresentedDebugLogEntry[] => (
  entries.map((entry, insertionIndex) => {
    const json = JSON.stringify(entry, null, 2);
    const requestId = entry.data?.requestId;
    return {
      entry,
      json,
      searchText: json.toLowerCase(),
      files: getFalMediaFiles(entry),
      generationId: typeof requestId === 'string' && requestId.length > 0 ? requestId : undefined,
      insertionIndex,
    };
  })
);

export const filterDebugLogEntries = ({ entries, search, mediaOnly }: {
  entries: PresentedDebugLogEntry[];
  search: string;
  mediaOnly: boolean;
}): PresentedDebugLogEntry[] => {
  const query = search.trim().toLowerCase();
  return entries
    .filter(item => (!mediaOnly || item.files.length > 0) && (!query || item.searchText.includes(query)))
    .sort((a, b) => mediaOnly
      ? b.entry.timestamp - a.entry.timestamp || b.insertionIndex - a.insertionIndex
      : a.entry.timestamp - b.entry.timestamp || a.insertionIndex - b.insertionIndex);
};

export const formatDebugLogTimestamp = (timestamp: number): string => {
  try {
    return new Date(timestamp).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return `${timestamp}`;
  }
};
