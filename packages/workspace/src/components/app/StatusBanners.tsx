import { useLocale } from '../../localization/LocaleProvider';
import type { UiMessage } from '../../localization/uiMessage';
import { StatusBannerStack, StatusMessage } from '../StatusBanner';

type StatusBannersProps = {
  error: string | null;
  blockedReason?: string | null;
  toast: UiMessage | null;
  displayMessage: (message: UiMessage) => string;
  isLowered: boolean;
  isBelowChip: boolean;
  onDismissError: () => void;
  onDismissBlockedReason?: () => void;
  onDismissToast: () => void;
  onOpenNodes: () => void;
};

export const StatusBanners = ({
  error,
  blockedReason = null,
  toast,
  displayMessage,
  isLowered,
  isBelowChip,
  onDismissError,
  onDismissBlockedReason,
  onDismissToast,
  onOpenNodes,
}: StatusBannersProps) => {
  const { t } = useLocale();
  const visibleBlockedReason = blockedReason && blockedReason !== error ? blockedReason : null;
  if (!error && !visibleBlockedReason && !toast) return null;
  const openNodes = () => {
    onDismissToast();
    onOpenNodes();
  };
  const opensNodes = toast !== null && typeof toast !== 'string' && toast.action === 'openNodes';
  return (
    <StatusBannerStack isLowered={isLowered && (error !== null || visibleBlockedReason !== null)} isBelowChip={isBelowChip}>
      {error && <StatusMessage message={error} variant="error" onClose={onDismissError} />}
      {visibleBlockedReason && <StatusMessage message={visibleBlockedReason} variant="error" onClose={onDismissBlockedReason} />}
      {toast && (
        <StatusMessage
          message={displayMessage(toast)}
          variant="success"
          {...(opensNodes ? { action: { label: t('snapshot.openNodes'), onClick: openNodes }, onClose: onDismissToast } : {})}
        />
      )}
    </StatusBannerStack>
  );
};
