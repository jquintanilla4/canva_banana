import type { DebugLogEntry, DebugLogMediaFile } from '../services/debugLog';

export interface PresentedDebugLogEntry {
  entry: DebugLogEntry;
  json: string;
  searchText: string;
  files: DebugLogMediaFile[];
  generationId?: string;
  insertionIndex: number;
}

export const presentDebugLogEntries = (entries: DebugLogEntry[]): PresentedDebugLogEntry[] => (
  entries.map((entry, insertionIndex) => {
    const json = JSON.stringify(entry, null, 2);
    const requestId = entry.generationResult?.requestId;
    return {
      entry,
      json,
      searchText: json.toLowerCase(),
      files: entry.generationResult?.files ?? [],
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
  const seenQianwenTasks = new Set<string>();
  return entries
    .filter(item => !mediaOnly || item.files.length > 0)
    .sort((a, b) => mediaOnly
      ? b.entry.timestamp - a.entry.timestamp || b.insertionIndex - a.insertionIndex
      : a.entry.timestamp - b.entry.timestamp || a.insertionIndex - b.insertionIndex)
    .filter(item => {
      const taskId = item.entry.data?.taskId;
      if (mediaOnly && item.entry.source === 'qianwen' && typeof taskId === 'string' && taskId) {
        if (seenQianwenTasks.has(taskId)) return false;
        seenQianwenTasks.add(taskId);
      }
      return !query || item.searchText.includes(query);
    });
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
