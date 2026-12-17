import { useLocale } from '../../localization/LocaleProvider';
import { StarIcon } from '../Icons';

const CLASS_NAMES = {
  small: 'size-[14px] rounded-full [&>svg]:size-[8px]',
  full: 'size-[20px] rounded-[6px] [&>svg]:size-[11px]',
  compact: 'size-[40px] rounded-[12px] [&>svg]:size-[22px]',
} as const;

export const FavoriteBadge = ({ size }: { size: keyof typeof CLASS_NAMES }) => {
  const { t } = useLocale();
  return (
    <span role="img" aria-label={t('canvas.favorite')} data-testid="node-favorite" className={`flex items-center justify-center bg-gray-950/75 text-amber-300 ${CLASS_NAMES[size]}`}>
      <StarIcon aria-hidden="true" />
    </span>
  );
};
