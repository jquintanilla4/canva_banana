import type { KeyboardEvent } from 'react';

export function focusMenuOption(event: KeyboardEvent, options: HTMLButtonElement[]) {
  const index = options.findIndex(option => option === document.activeElement);
  if (index < 0) return;
  let next: number;
  switch (event.key) {
    case 'ArrowDown': next = (index + 1) % options.length; break;
    case 'ArrowUp': next = (index + options.length - 1) % options.length; break;
    case 'Home': next = 0; break;
    case 'End': next = options.length - 1; break;
    default: return;
  }
  event.preventDefault();
  event.stopPropagation();
  options[next]?.focus();
}
