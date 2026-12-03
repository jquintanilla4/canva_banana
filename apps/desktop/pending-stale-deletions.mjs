const pendingStaleDeletions = new Map();

export const recordPendingStaleDeletions = (stalePaths, targetPath, { unconditional = false } = {}) => {
  for (const stalePath of stalePaths) {
    const wasUnconditional = pendingStaleDeletions.get(stalePath)?.unconditional === true;
    pendingStaleDeletions.set(stalePath, { targetPath, unconditional: unconditional || wasUnconditional });
  }
};

export const getPendingStaleDeletion = (stalePath) => pendingStaleDeletions.get(stalePath) ?? null;

export const clearPendingStaleDeletion = (stalePath) => {
  pendingStaleDeletions.delete(stalePath);
};

export const hasPendingStaleDeletionsFor = (targetPath) => (
  [...pendingStaleDeletions.values()].some(entry => entry.targetPath === targetPath)
);

export const listPendingStaleDeletions = () => [...pendingStaleDeletions.entries()];

export const getPendingStaleDeletions = () => [...pendingStaleDeletions.keys()];

export const isPendingStaleDeletionUnconditional = (stalePath) => pendingStaleDeletions.get(stalePath)?.unconditional === true;

export const listUnconditionalPendingStalePaths = () => (
  [...pendingStaleDeletions.entries()].filter(([, entry]) => entry.unconditional).map(([stalePath]) => stalePath)
);
