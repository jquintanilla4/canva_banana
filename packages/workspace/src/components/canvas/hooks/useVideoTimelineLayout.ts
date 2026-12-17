import { useLayoutEffect, useRef } from 'react';

export function useVideoTimelineLayout() {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { dialog.close(); };
  }, []);

  return dialogRef;
}
