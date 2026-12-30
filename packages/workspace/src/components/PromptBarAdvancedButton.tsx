import type { Ref } from 'react';

interface PromptBarAdvancedButtonProps {
  ref: Ref<HTMLButtonElement>;
  id: string;
  label: string;
  ariaLabel: string;
  disabled: boolean;
  open: boolean;
  hasError?: boolean;
  onToggle: () => void;
}

export const PromptBarAdvancedButton = ({
  ref, id, label, ariaLabel, disabled, open, hasError, onToggle,
}: PromptBarAdvancedButtonProps) => (
  <button
    ref={ref}
    id={id}
    type="button"
    disabled={disabled}
    aria-label={ariaLabel}
    aria-expanded={open}
    aria-controls={`${id}-panel`}
    onClick={onToggle}
    className={`rounded-full px-3 py-1 text-xs font-semibold text-white transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 disabled:cursor-not-allowed disabled:opacity-50 ${hasError ? 'ring-2 ring-red-400' : ''} ${
      open
        ? 'bg-blue-700 hover:bg-blue-600 active:bg-blue-800'
        : 'bg-blue-600 hover:bg-[color-mix(in_oklab,var(--color-blue-600)_75%,var(--color-blue-500))] active:bg-blue-700'
    }`}
  >
    {label}
  </button>
);
