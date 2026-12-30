import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { version } from '../../../package.json';
import { AboutDialog } from '../AboutDialog';

afterEach(cleanup);

it('shows the version, the publisher and a link for each open-source credit', () => {
  render(<AboutDialog onClose={vi.fn()} />);
  expect(screen.getByRole('dialog', { name: 'The Institute' })).toBeTruthy();
  expect(screen.getByText(`Version ${version}`)).toBeTruthy();
  expect(screen.getByText('Made by The Institute')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'React Flow (xyflow)' }).getAttribute('href')).toBe('https://reactflow.dev');
});

it('closes from Escape and the button, and returns focus', () => {
  const trigger = document.createElement('button');
  document.body.append(trigger);
  trigger.focus();
  const onClose = vi.fn();
  const { unmount } = render(<AboutDialog onClose={onClose} />);
  const close = screen.getByRole('button', { name: 'Close' });
  expect(document.activeElement).toBe(close);
  fireEvent.keyDown(close, { key: 'Escape' });
  fireEvent.click(close);
  expect(onClose).toHaveBeenCalledTimes(2);
  unmount();
  expect(document.activeElement).toBe(trigger);
  trigger.remove();
});

it('keeps Tab inside the dialog', () => {
  render(<AboutDialog onClose={vi.fn()} />);
  const close = screen.getByRole('button', { name: 'Close' });
  const link = screen.getByRole('link');
  fireEvent.keyDown(close, { key: 'Tab' });
  expect(document.activeElement).toBe(link);
  fireEvent.keyDown(link, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(close);
});
