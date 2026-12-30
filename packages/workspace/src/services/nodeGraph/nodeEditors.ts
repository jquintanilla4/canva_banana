type NodeEditor = { flush: () => void; getError?: () => string | undefined };

export type NodeEditors = {
  register: (nodeId: string, editor: NodeEditor) => () => void;
  flush: () => void;
  getError: (nodeId: string) => string | undefined;
};

export const createNodeEditors = (): NodeEditors => {
  const editors = new Map<string, Set<NodeEditor>>();
  return {
    register: (nodeId, editor) => {
      const registered = editors.get(nodeId) ?? new Set<NodeEditor>();
      registered.add(editor);
      editors.set(nodeId, registered);
      return () => {
        registered.delete(editor);
        if (registered.size === 0 && editors.get(nodeId) === registered) editors.delete(nodeId);
      };
    },
    flush: () => [...editors.values()].forEach(registered => registered.forEach(editor => editor.flush())),
    getError: nodeId => {
      for (const editor of editors.get(nodeId) ?? []) {
        const error = editor.getError?.();
        if (error) return error;
      }
      return undefined;
    },
  };
};
