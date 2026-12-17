import { useLocale } from '../../localization/LocaleProvider';
import type { UiMessage } from '../../localization/uiMessage';
import { StatusBannerStack, StatusMessage } from '../StatusBanner';

type StatusBannersProps = {
  error: string | null;
  toast: UiMessage | null;
  displayMessage: (message: UiMessage) => string;
  isLowered: boolean;
  isBelowChip: boolean;
  onDismissError: () => void;
  onDismissToast: () => void;
  onOpenNodes: () => void;
};

export const StatusBanners = ({ error, toast, displayMessage, isLowered, isBelowChip, onDismissError, onDismissToast, onOpenNodes }: StatusBannersProps) => {
  const { t } = useLocale();
  if (!error && !toast) return null;
  const openNodes = () => {
    onDismissToast();
    onOpenNodes();
  };
  const opensNodes = toast !== null && typeof toast !== 'string' && toast.action === 'openNodes';
  return (
    <StatusBannerStack isLowered={isLowered && error !== null} isBelowChip={isBelowChip}>
      {error && <StatusMessage message={error} variant="error" onClose={onDismissError} />}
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
