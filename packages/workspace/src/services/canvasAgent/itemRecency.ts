export type RecencyKey = { addedAt?: number; order: number };

export const newerFirst = (left: RecencyKey, right: RecencyKey) => {
  const leftKnown = left.addedAt !== undefined;
  const rightKnown = right.addedAt !== undefined;
  if (leftKnown && rightKnown && left.addedAt !== right.addedAt) return (right.addedAt as number) - (left.addedAt as number);
  if (leftKnown !== rightKnown) return leftKnown ? -1 : 1;
  return right.order - left.order;
};

export const formatAddedAt = (addedAt: number) => `${new Date(addedAt).toISOString().slice(0, 19)}Z`;
