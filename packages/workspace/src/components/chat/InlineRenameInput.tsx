import React, { useEffect, useRef, useState } from 'react';

export const InlineRenameInput: React.FC<{
  initialValue: string;
  onCommit: (value: string) => void;
  onCancel: () => void;
  className?: string;
  ariaLabel?: string;
}> = ({ initialValue, onCommit, onCancel, className, ariaLabel }) => {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const skipCommitRef = useRef(false);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);
  return (
    <input
      ref={inputRef}
      value={value}
      aria-label={ariaLabel}
      onFocus={event => event.currentTarget.select()}
      onChange={event => setValue(event.target.value)}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') {
          event.preventDefault();
          skipCommitRef.current = true;
          onCommit(value);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          skipCommitRef.current = true;
          onCancel();
        }
      }}
      onBlur={() => {
        if (skipCommitRef.current) {
          skipCommitRef.current = false;
          return;
        }
        onCommit(value);
      }}
      className={className}
    />
  );
};
