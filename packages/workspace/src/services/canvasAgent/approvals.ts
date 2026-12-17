export type ApprovalDecision = 'approved' | 'denied' | 'expired';

export type ApprovalRegistry = {
  wait: (requestId: string, signal?: AbortSignal) => Promise<ApprovalDecision>;
  decide: (requestId: string, decision: Exclude<ApprovalDecision, 'expired'>) => boolean;
  expireAll: () => void;
  isPending: (requestId: string) => boolean;
};

export const createApprovalRegistry = (): ApprovalRegistry => {
  const pending = new Map<string, (decision: ApprovalDecision) => void>();
  return {
    wait: (requestId, signal) => new Promise(resolve => {
      if (signal?.aborted) {
        resolve('expired');
        return;
      }
      const onAbort = () => settle('expired');
      const settle = (decision: ApprovalDecision) => {
        if (!pending.has(requestId)) return;
        pending.delete(requestId);
        signal?.removeEventListener('abort', onAbort);
        resolve(decision);
      };
      pending.set(requestId, settle);
      signal?.addEventListener('abort', onAbort, { once: true });
    }),
    decide: (requestId, decision) => {
      const settle = pending.get(requestId);
      if (!settle) return false;
      settle(decision);
      return true;
    },
    expireAll: () => {
      [...pending.values()].forEach(settle => settle('expired'));
    },
    isPending: requestId => pending.has(requestId),
  };
};
