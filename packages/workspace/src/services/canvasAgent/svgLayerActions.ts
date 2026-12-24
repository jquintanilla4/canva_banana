import type { Translate } from '../../../../localization/index.mjs';
import type { CanvasImage } from '../../types';
import { openSvgLayers, prepareSvgLayerEdit, renderSvgLayers, type SvgLayerEdit } from '../svgLayers';

export const svgLayerActions = (
  find: (id: string) => CanvasImage,
  tokenOf: (file: File) => number | null,
  t: Translate,
) => ({
  listSvgLayers: async (id: string) => {
    const image = find(id);
    const doc = await openSvgLayers(image);
    return { revision: tokenOf(image.file), layers: doc.layers };
  },
  prepareSvgLayers: async (id: string, revision: number, edits: readonly SvgLayerEdit[]) => {
    const source = find(id);
    if (tokenOf(source.file) !== revision) throw new Error('The SVG changed. List its layers again.');
    const doc = await openSvgLayers(source);
    const image = await prepareSvgLayerEdit(source, doc, renderSvgLayers(doc, edits));
    const summary = edits.map(change => {
      const layer = doc.layers[change.id - 1];
      const name = layer.name || t('svgEditor.layer', { number: layer.id });
      return [
        name,
        change.visible === undefined ? '' : t(change.visible ? 'svgEditor.show' : 'svgEditor.hide', { name }),
        change.order && t(change.order === 'forward' ? 'svgEditor.forward' : 'svgEditor.backward'),
        change.text !== undefined && `${t('svgEditor.text')} “${change.text}”`,
        change.fill && `${t('svgEditor.fill')} ${change.fill}`,
        change.stroke && `${t('svgEditor.stroke')} ${change.stroke}`,
        change.opacity !== undefined && `${t('svgEditor.opacity')} ${Math.round(change.opacity * 100)}%`,
        change.dx && `${t('svgEditor.dx')} ${change.dx}`,
        change.dy && `${t('svgEditor.dy')} ${change.dy}`,
      ].filter(Boolean).join(' · ');
    }).join('\n');
    return { source, image, summary };
  },
});
