import { PROMPT_BAR_FOOTER_MARGIN_BOTTOM } from './promptBarFooterLayout';

// Shared geometry for the edge-docked side panels (prompt chat on the left, notes on the
// right) so the two stay visually symmetric from a single source of truth.
const SIDE_PANEL_MIN_WIDTH_PX = 380;
const SIDE_PANEL_MAX_WIDTH_PX = 620;
const SIDE_PANEL_VIEWPORT_SHARE = 0.33;
export const SIDE_PANEL_EDGE_INSET_REM = 0.625;
export const SIDE_PANEL_WIDTH = `clamp(${SIDE_PANEL_MIN_WIDTH_PX}px, ${SIDE_PANEL_VIEWPORT_SHARE * 100}vw, ${SIDE_PANEL_MAX_WIDTH_PX}px)`;
export const SIDE_PANEL_EDGE_INSET = `${SIDE_PANEL_EDGE_INSET_REM}rem`;
export const SIDE_PANEL_TOP_OFFSET = 'calc(3.25rem + 14px)'; // Aligns below the lower edge of the top toolbar.
export const SIDE_PANEL_BOTTOM_OFFSET = `calc(${PROMPT_BAR_FOOTER_MARGIN_BOTTOM} + 5px)`; // Lifts the panel to the prompt bar bottom edge.
export const SIDE_PANEL_TOGGLE_SIZE_REM = 2.64; // Matches the normal prompt bar submit button.
export const SIDE_PANEL_TOGGLE_VIEWPORT_GAP = '1rem'; // Keeps the toggle reachable on narrow screens.

export const getSidePanelWidthPx = (viewportWidth: number): number => (
  Math.min(SIDE_PANEL_MAX_WIDTH_PX, Math.max(SIDE_PANEL_MIN_WIDTH_PX, viewportWidth * SIDE_PANEL_VIEWPORT_SHARE))
);
