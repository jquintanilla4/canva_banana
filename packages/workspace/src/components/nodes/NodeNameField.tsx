import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { CANVAS_INTERACTION_BOUNDARY_PROPS } from '../../utils/canvasInteractionBoundary';
import { useNodeActions } from './NodeViewContext';

type NodeNameFieldProps = {
  id: string;
  name: string;
  label: string;
  placeholder?: string;
  maxLength: number;
  className: string;
  style?: CSSProperties;
  onDone: (name: string | null) => void;
};

export const NodeNameField = ({ id, name, label, placeholder, maxLength, className, style, onDone }: NodeNameFieldProps) => {
  const { editors } = useNodeActions();
  const inputRef = useRef<HTMLInputElement>(null);
  const isDone = useRef(false);
  useLayoutEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, []);
  const finish = (value: string | null) => {
    if (isDone.current) return;
    isDone.current = true;
    onDone(value);
  };
  useLayoutEffect(() => editors.register(id, {
    flush: () => { if (inputRef.current) finish(inputRef.current.value); },
  }));
  return (
    <input
      {...CANVAS_INTERACTION_BOUNDARY_PROPS}
      ref={inputRef}
      defaultValue={name}
      maxLength={maxLength}
      aria-label={label}
      placeholder={placeholder}
      onBlur={event => finish(event.currentTarget.value)}
      onDoubleClick={event => event.stopPropagation()}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key !== 'Enter' && event.key !== 'Escape') return;
        event.preventDefault();
        finish(event.key === 'Enter' ? event.currentTarget.value : null);
      }}
      className={`nodrag nopan min-w-0 max-w-full border border-white/25 bg-[#0c0e12] font-semibold outline-none placeholder:font-normal placeholder:text-gray-500 focus:border-sky-300/70 ${className}`}
      style={style}
    />
  );
};
