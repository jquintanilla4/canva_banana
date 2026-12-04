import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { titleBarMenuIds, type TitleBarMenuId } from '../../../localization/index.mjs';
import { useLocale } from '../localization/LocaleProvider';

export const WINDOWS_TITLE_BAR_HEIGHT = 'env(titlebar-area-height, 32px)';

const moreId = 'more';
const moreGlyph = '…';
type MenuId = TitleBarMenuId | typeof moreId;

const dragRegion = { WebkitAppRegion: 'drag' } as CSSProperties;
const menuButton = { WebkitAppRegion: 'no-drag' } as CSSProperties;
const menuSizing = 'shrink-0 px-2 text-[13px] leading-none';

export function WindowsTitleBar({ showMenu, hideMenus }: {
  hideMenus: boolean;
  showMenu: (menuId: MenuId, x: number, overflowFrom?: number, keyboard?: boolean) => Promise<boolean | void>;
}) {
  const { t } = useLocale();
  const [openMenu, setOpenMenu] = useState<MenuId | null>(null);
  const editorBeforeMenuFocus = useRef<HTMLElement | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [visibleCount, setVisibleCount] = useState(titleBarMenuIds.length);

  useLayoutEffect(() => {
    const nav = navRef.current;
    const ruler = measureRef.current;
    if (!nav || !ruler || typeof ResizeObserver === 'undefined') return;

    const update = () => {
      const available = nav.clientWidth - parseFloat(getComputedStyle(nav).paddingLeft || '0');
      const widths = Array.from(ruler.children, item => item.getBoundingClientRect().width);
      const fullWidth = widths.slice(0, titleBarMenuIds.length).reduce((sum, width) => sum + width, 0);
      let count = titleBarMenuIds.length;
      if (fullWidth > available) {
        let used = widths[titleBarMenuIds.length];
        for (count = 0; count < titleBarMenuIds.length && used + widths[count] <= available; count += 1) {
          used += widths[count];
        }
      }
      setVisibleCount(count);
    };

    const observer = new ResizeObserver(update);
    observer.observe(nav);
    observer.observe(ruler);
    update();
    return () => observer.disconnect();
  }, [t]);

  const displayedMenus: readonly MenuId[] = visibleCount < titleBarMenuIds.length
    ? [...titleBarMenuIds.slice(0, visibleCount), moreId]
    : titleBarMenuIds;

  const open = async (menuId: MenuId, button: HTMLButtonElement, keyboard: boolean) => {
    if (navRef.current?.contains(document.activeElement)) {
      const editor = editorBeforeMenuFocus.current;
      if (editor?.isConnected) editor.focus({ preventScroll: true });
    }
    setOpenMenu(menuId);
    try {
      const focusDuringPopup = document.activeElement;
      const x = button.getBoundingClientRect().left;
      const overflowFrom = menuId === moreId ? visibleCount : undefined;
      if (keyboard) {
        const dismissed = await showMenu(menuId, x, overflowFrom, true);
        if (dismissed && button.isConnected && document.activeElement === focusDuringPopup) {
          button.focus({ preventScroll: true });
        }
      } else if (overflowFrom !== undefined) {
        await showMenu(menuId, x, overflowFrom);
      } else {
        await showMenu(menuId, x);
      }
    } catch (error) {
      console.error('Could not open the Windows menu:', error);
    } finally {
      setOpenMenu(current => current === menuId ? null : current);
    }
  };

  return (
    <div className="relative z-20 overflow-hidden bg-[#202020] text-zinc-100" style={{ height: WINDOWS_TITLE_BAR_HEIGHT }}>
      <span ref={measureRef} aria-hidden="true" className="pointer-events-none invisible absolute flex w-max">
        {titleBarMenuIds.map(id => <span key={id} className={menuSizing}>{t(`menu.${id}`)}</span>)}
        <span className={menuSizing}>{moreGlyph}</span>
      </span>
      <nav
        ref={navRef}
        aria-label={t('menu.application')}
        className="flex h-full items-stretch pl-1"
        style={{ ...dragRegion, width: 'env(titlebar-area-width, 100%)' }}
        onFocus={event => {
          const previous = event.relatedTarget;
          if (event.currentTarget.contains(previous)) return;
          editorBeforeMenuFocus.current = previous instanceof HTMLElement
            && (previous.matches('input, textarea') || previous.isContentEditable) ? previous : null;
        }}
      >
        {!hideMenus && displayedMenus.map(id => (
          <button
            key={id}
            type="button"
            aria-label={id === moreId ? t('menu.more') : undefined}
            aria-haspopup="menu"
            aria-expanded={openMenu === id}
            className={menuSizing + ' hover:bg-white/10 aria-expanded:bg-white/15 focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-white'}
            style={menuButton}
            onMouseDown={event => event.preventDefault()}
            onClick={event => void open(id, event.currentTarget, event.detail === 0 && document.activeElement === event.currentTarget)}
            onKeyDown={event => {
              if (event.key !== 'ArrowDown') return;
              event.preventDefault();
              void open(id, event.currentTarget, true);
            }}
          >
            {id === moreId ? moreGlyph : t(`menu.${id}`)}
          </button>
        ))}
      </nav>
    </div>
  );
}
