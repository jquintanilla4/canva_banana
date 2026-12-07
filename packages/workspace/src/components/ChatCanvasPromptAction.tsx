import { useState } from 'react';
import { useLocale } from '../localization/LocaleProvider';
import type { CanvasPromptAgent, CanvasPromptProposal, CanvasPromptSnapshot } from '../services/canvasPromptAgent';

export function ChatCanvasPromptAction({ proposal, snapshot, agent, onDone, onDismiss }: {
  proposal: CanvasPromptProposal;
  snapshot: CanvasPromptSnapshot;
  agent: CanvasPromptAgent;
  onDone: (message: string) => void;
  onDismiss: () => void;
}) {
  const { t } = useLocale();
  const [error, setError] = useState<'mode' | 'changed' | null>(null);
  const button = 'rounded-md border border-white/15 px-2.5 py-1.5 text-xs text-gray-200 hover:bg-white/10';
  return (
    <div className="mb-2 max-h-[42dvh] space-y-2 overflow-y-auto rounded-md border border-white/10 p-2.5 text-xs text-gray-300">
      {snapshot.originalPrompt && <details className="rounded border border-white/10 p-2">
        <summary className="cursor-pointer">{t('agent.originalPrompt')}</summary>
        <p className="mt-1 whitespace-pre-wrap break-words">{snapshot.originalPrompt}</p>
      </details>}
      {proposal.drafts.map(draft => (
        <div key={draft.mode} className="space-y-2 rounded border border-white/10 p-2">
          <p className="font-medium text-gray-100">{snapshot.context.targets[draft.mode]?.modelLabel}</p>
          <p className="whitespace-pre-wrap break-words">{draft.text}</p>
          <button type="button" className={button} onClick={() => {
            const applied = agent.apply(snapshot, draft);
            if (applied === 'applied') onDone(t('agent.promptApplied'));
            else setError(applied);
          }}>{t(draft.mode === 'image' ? 'agent.applyImagePrompt' : 'agent.applyVideoPrompt')}</button>
        </div>
      ))}
      {error && <p role="alert" className="text-amber-200">{t(error === 'mode' ? 'agent.switchPromptMode' : 'agent.promptChanged')}</p>}
      <button type="button" className={button} onClick={onDismiss}>{t('batch.dismiss')}</button>
    </div>
  );
}
