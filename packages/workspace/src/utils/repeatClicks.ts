import { getWorkspacePortal } from '../services/runtimeConfig';

export const PRESS_SHIELD_MS = 600;
const SHIELD_TEST_ID = 'press-shield';

export const isRepeatClick = ({ detail }: { detail: number }): boolean => detail > 1;

export const shieldFromRepeatPress = (layerClassName: string): (() => void) => {
  const shield = document.createElement('div');
  shield.className = `fixed inset-0 ${layerClassName}`;
  shield.dataset.testid = SHIELD_TEST_ID;
  ['pointerdown', 'mousedown', 'click', 'dblclick'].forEach(type => shield.addEventListener(type, event => {
    event.preventDefault();
    event.stopPropagation();
  }));
  getWorkspacePortal().appendChild(shield);
  const timer = setTimeout(() => shield.remove(), PRESS_SHIELD_MS);
  return () => {
    clearTimeout(timer);
    shield.remove();
  };
};
