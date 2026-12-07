import type { ReactNode } from 'react';
import { Tooltip } from '../Tooltip';

interface CanvasActionButtonProps {
  onClick: () => void;
  disabled?: boolean;
  title: string;
  ariaLabel?: string;
  children: ReactNode;
}

export function CanvasActionButton({ onClick, disabled, title, ariaLabel, children }: CanvasActionButtonProps) {
  return (
    <Tooltip label={title}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={ariaLabel ?? title}
        className="p-2.5 rounded-md transition-colors duration-200 bg-gray-700 hover:bg-gray-600 text-white disabled:opacity-50 disabled:cursor-not-allowed shadow-lg"
      >
        {children}
      </button>
    </Tooltip>
  );
}
