const imageElementSourceFiles = new WeakMap<HTMLImageElement, File>();

export const registerImageElementSourceFile = (
  element: HTMLImageElement | HTMLVideoElement | null | undefined,
  file: File | null | undefined,
): void => {
  if (!element || !file) return;
  if (typeof HTMLImageElement !== 'undefined' && !(element instanceof HTMLImageElement)) return;
  imageElementSourceFiles.set(element as HTMLImageElement, file);
};

export const getImageElementSourceFile = (element: HTMLImageElement): File | undefined =>
  imageElementSourceFiles.get(element);
