import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KebabIcon } from '../Icons';

export const MENU_ITEM_CLASS = 'flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-medium text-gray-200 transition-colors hover:bg-white/10';
export const DANGER_MENU_ITEM_CLASS = `${MENU_ITEM_CLASS} text-red-200 hover:bg-red-400/10 hover:text-red-100`;

export const KebabMenu: React.FC<{
  ariaLabel: string;
  menuClassName?: string;
  children: (close: () => void) => React.ReactNode;
}> = ({ ariaLabel, menuClassName = 'min-w-[12rem]', children }) => {
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const toggle = () => {
    if (!open && triggerRef.current) {
      setOpenUp(triggerRef.current.getBoundingClientRect().bottom > window.innerHeight * 0.6);
    }
    setOpen(prev => !prev);
  };

  return (
    <div ref={wrapperRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={ariaLabel}
        className="flex h-7 w-7 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-white/10 hover:text-gray-200"
      >
        <KebabIcon className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div
          role="menu"
          className={`absolute right-0 z-30 rounded-md border border-white/10 bg-[#080A16] py-1 shadow-[0_8px_24px_rgba(0,0,0,0.4)] ${openUp ? 'bottom-full mb-1' : 'top-full mt-1'} ${menuClassName}`}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
};
