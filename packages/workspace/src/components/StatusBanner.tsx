import type { ReactNode } from 'react';
import { useLocale } from '../localization/LocaleProvider';

type StatusMessageProps = {
  message: string;
  variant: 'error' | 'success';
  onClose?: () => void;
  action?: { label: string; onClick: () => void };
};

type BannerPositionProps = { isLowered?: boolean; isBelowChip?: boolean };

const getTopClass = (isLowered: boolean, isBelowChip: boolean): string => {
  if (isBelowChip) return isLowered ? 'top-[180px]' : 'top-[128px]';
  return isLowered ? 'top-[104px]' : 'top-20';
};

const variantStyles = {
  error: 'bg-red-500',
  success: 'bg-green-500',
} as const;

export const StatusMessage = ({ message, variant, onClose, action }: StatusMessageProps) => {
  const { t } = useLocale();
  return (
    <div className={`pointer-events-auto relative ${variantStyles[variant]} text-white p-3 rounded-md shadow-lg text-center`}>
      <p>{message}</p>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="mt-2 rounded-md bg-black/25 px-3 py-1 text-sm font-semibold transition-colors hover:bg-black/40 focus-visible:outline-2 focus-visible:outline-white"
        >
          {action.label}
        </button>
      )}
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="absolute -top-1 -right-1 text-2xl font-bold bg-black/20 rounded-full h-6 w-6 flex items-center justify-center leading-none"
          aria-label={t('common.dismiss')}
        >
          &times;
        </button>
      )}
    </div>
  );
};

export const StatusBannerStack = ({ isLowered = false, isBelowChip = false, children }: BannerPositionProps & { children: ReactNode }) => (
  <div className={`pointer-events-none absolute ${getTopClass(isLowered, isBelowChip)} left-1/2 -translate-x-1/2 z-20 flex max-w-md flex-col items-center gap-2`}>
    {children}
  </div>
);

export const StatusBanner = ({ isLowered, isBelowChip, ...message }: StatusMessageProps & BannerPositionProps) => (
  <StatusBannerStack isLowered={isLowered} isBelowChip={isBelowChip}><StatusMessage {...message} /></StatusBannerStack>
);
