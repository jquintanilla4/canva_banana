import { useEffect, useRef, useState, type ComponentType, type CSSProperties, type KeyboardEvent, type ReactNode, type SVGProps } from 'react';
import { ConfirmIcon } from '../Icons';
import { NodePopover, type PopoverAnchor } from './NodePopover';

export type NodeMenuItem = {
  id: string;
  label: string;
  detail?: string;
  showsDetail?: boolean;
  Icon?: ComponentType<SVGProps<SVGSVGElement>>;
  iconColor?: string;
  isChecked?: boolean;
  isDanger?: boolean;
  disabled?: boolean;
  startsGroup?: boolean;
  heading?: string;
  section?: string;
  onSelect: () => void;
};

type NodeMenuListProps = {
  anchor: PopoverAnchor;
  label: string;
  items: readonly NodeMenuItem[];
  emptyText?: string;
  showsTitle?: boolean;
  onClose: (restoreFocus: boolean) => void;
};

const TYPEAHEAD_RESET_MS = 500;
const STEPS: Partial<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 };

const getIconStyle = ({ iconColor }: NodeMenuItem): CSSProperties | undefined => (iconColor ? { color: iconColor } : undefined);

export const NodeMenuList = ({ anchor, label, items, emptyText, showsTitle = false, onClose }: NodeMenuListProps) => {
  const listRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const getOptions = () => [...listRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []];

  useEffect(() => {
    const [first] = getOptions();
    (first ?? listRef.current)?.focus({ preventScroll: true });
  }, []);

  const focusMatch = (key: string, options: HTMLButtonElement[]) => {
    const now = Date.now();
    typed.current = { text: (now - typed.current.at > TYPEAHEAD_RESET_MS ? '' : typed.current.text) + key.toLowerCase(), at: now };
    const { text } = typed.current;
    const labels = options.map(option => option.textContent?.trim().toLowerCase() ?? '');
    const index = labels.findIndex(label => label.startsWith(text));
    options[index < 0 ? labels.findIndex(label => label.includes(` ${text}`)) : index]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const options = getOptions();
    const index = options.findIndex(option => option === document.activeElement);
    const step = STEPS[event.key];
    if (event.key === 'Tab') {
      event.preventDefault();
      onClose(true);
    } else if (step && options.length > 0) {
      event.preventDefault();
      options[(index + step + options.length) % options.length].focus();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      options.at(event.key === 'Home' ? 0 : -1)?.focus();
    } else if (event.key.length === 1 && event.key !== ' ' && !event.metaKey && !event.ctrlKey && !event.altKey) {
      focusMatch(event.key, options);
    }
  };

  return (
    <NodePopover anchor={anchor} label={label} role="menu" className="min-w-[188px]" onClose={onClose} onKeyDown={handleKeyDown}>
      <div ref={listRef} tabIndex={-1} className="outline-none">
        {showsTitle && <p className="px-[10px] pb-[4px] pt-[6px] text-[12px] leading-[16px] text-gray-400" aria-hidden="true">{label}</p>}
        {items.length === 0 && <p className="px-[10px] py-[8px] text-[13px] leading-[18px] text-gray-400">{emptyText}</p>}
        {items.map(item => (
          <div key={item.id} role="none" className={item.startsGroup && item !== items[0] ? 'mt-[4px] border-t border-white/10 pt-[4px]' : undefined}>
            {item.heading && <p className="px-[10px] pb-[2px] pt-[5px] text-[11.5px] leading-[15px] text-gray-400" aria-hidden="true">{item.heading}</p>}
            <button
              type="button"
              role={item.isChecked === undefined ? 'menuitem' : 'menuitemcheckbox'}
              aria-checked={item.isChecked}
              aria-description={item.section}
              tabIndex={-1}
              disabled={item.disabled}
              title={item.detail}
              onClick={() => {
                onClose(true);
                item.onSelect();
              }}
              className={`flex w-full items-center gap-[10px] rounded-[7px] px-[10px] py-[7px] text-left text-[13px] leading-[18px] outline-none transition-colors hover:bg-white/10 focus:bg-white/10 disabled:cursor-default disabled:opacity-45 disabled:hover:bg-transparent ${item.isDanger ? 'text-red-300' : ''}`}
            >
              {item.Icon && <item.Icon className="size-[15px] shrink-0 text-gray-400" style={getIconStyle(item)} aria-hidden="true" />}
              <span className="min-w-0 max-w-[260px] flex-1">
                <span className="block truncate">{item.label}</span>
                {item.showsDetail && <span className="block whitespace-normal text-[11.5px] leading-[15px] text-gray-400">{item.detail}</span>}
              </span>
              {item.isChecked && <ConfirmIcon className="size-[11px] shrink-0 text-sky-300" aria-hidden="true" />}
            </button>
          </div>
        ))}
      </div>
    </NodePopover>
  );
};

export const NodeMenu = ({ label, items, className, title, children }: {
  label: string;
  title?: string;
  items: readonly NodeMenuItem[];
  className: string;
  children: ReactNode;
}) => {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={title}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onClick={event => {
          event.stopPropagation();
          const { currentTarget } = event;
          setAnchor(current => (current ? null : currentTarget));
        }}
        className={className}
      >
        {children}
      </button>
      {anchor && (
        <NodeMenuList
          anchor={anchor}
          label={label}
          items={items}
          onClose={restoreFocus => {
            if (restoreFocus) anchor.focus({ preventScroll: true });
            setAnchor(null);
          }}
        />
      )}
    </>
  );
};
