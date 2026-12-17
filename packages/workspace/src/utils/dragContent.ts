export type DragKind = 'files' | 'link';

export const readDragKind = ({ types }: Pick<DataTransfer, 'types'>): DragKind | null => {
  if (types.includes('Files')) return 'files';
  return types.includes('text/uri-list') ? 'link' : null;
};
