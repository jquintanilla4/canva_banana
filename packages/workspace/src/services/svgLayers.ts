import type { CanvasImage } from '../types';
import { getSvgSource, wrapSvgCrop, type SvgSource } from './imageOperations';
import { loadImageFromBlob } from './mediaService';
import { decodeSvgBytes, isSvgImage, parseSvg, readBlobBytes, SVG_MIME_TYPE } from './svgMedia';

export interface SvgLayer {
  id: number;
  parent: number | null;
  depth: number;
  kind: string;
  name: string;
  visible: boolean;
  movable: boolean;
  opacity: number;
  fill?: string;
  stroke?: string;
  text?: string;
}

export interface SvgLayerEdit {
  id: number;
  visible?: boolean;
  opacity?: number;
  fill?: string;
  stroke?: string;
  text?: string;
  dx?: number;
  dy?: number;
  order?: 'forward' | 'backward';
}

export interface SvgLayerDocument {
  source: SvgSource;
  root: SVGSVGElement;
  xml: string;
  rules: CSSStyleRule[];
  layers: SvgLayer[];
}

const containers = new Set(['g', 'a', 'svg', 'switch', 'text', 'tspan', 'textPath']);
const graphics = new Set(['rect', 'ellipse', 'circle', 'line', 'path', 'polygon', 'polyline', 'use', 'image', 'foreignObject']);
const textKinds = new Set(['text', 'tspan', 'textPath']);
const paintable = new Set(['rect', 'ellipse', 'circle', 'line', 'path', 'polygon', 'polyline', 'use', ...textKinds]);
const children = (parent: Element) => Array.from(parent.children).filter((child): child is SVGElement =>
  child instanceof SVGElement && (containers.has(child.localName) || graphics.has(child.localName)));

const styleRules = (root: SVGSVGElement) => {
  const styles = root.querySelectorAll('style');
  if (!styles.length) return [];
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(Array.from(styles, style => style.textContent).join('\n'));
  return Array.from(sheet.cssRules).filter((rule): rule is CSSStyleRule => rule instanceof CSSStyleRule).reverse();
};

const property = (node: SVGElement, key: string, rules: CSSStyleRule[]) => {
  const inline = node.style.getPropertyValue(key);
  if (node.style.getPropertyPriority(key)) return inline;
  let value = inline;
  for (const rule of rules) {
    const candidate = rule.style.getPropertyValue(key);
    if (!candidate || !node.matches(rule.selectorText)) continue;
    if (rule.style.getPropertyPriority(key)) return candidate;
    value ||= candidate;
  }
  return value || node.getAttribute(key) || '';
};
const paint = (node: SVGElement, key: string, rules: CSSStyleRule[]): string => {
  const value = property(node, key, rules);
  if (value && value !== 'inherit') return value;
  return node.parentElement instanceof SVGElement ? paint(node.parentElement, key, rules) : '';
};
const spanOffsets = (node: SVGElement, key: string) => (node.getAttribute(key)?.trim() || '0').split(/[ ,]+/);
const textNodes = (node: SVGElement) => Array.from(node.childNodes).filter(child =>
  child.nodeType === Node.TEXT_NODE || child.nodeType === Node.CDATA_SECTION_NODE);

const describe = (node: SVGElement, id: number, parent: number | null, depth: number, rules: CSSStyleRule[]): SvgLayer => {
  const kind = node.localName;
  const text = textKinds.has(kind) && !children(node).length ? textNodes(node).map(child => child.textContent).join('') : undefined;
  const name = node.getAttribute('inkscape:label') || node.getAttribute('data-name') || node.getAttribute('aria-label')
    || node.querySelector(':scope > title')?.textContent || node.id || text?.trim().slice(0, 60) || '';
  const opacity = property(node, 'opacity', rules);
  const alpha = parseFloat(opacity) / (opacity.endsWith('%') ? 100 : 1);
  return {
    id, parent, depth, kind, name, text,
    movable: kind !== 'textPath' && (kind !== 'tspan' || ['dx', 'dy'].every(key => Number.isFinite(Number(spanOffsets(node, key)[0])))),
    visible: property(node, 'display', rules) !== 'none' && property(node, 'visibility', rules) !== 'hidden',
    opacity: Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1,
    ...(paintable.has(kind) ? { fill: paint(node, 'fill', rules), stroke: paint(node, 'stroke', rules) } : {}),
  };
};

const walkLayers = (root: SVGSVGElement, visit: (node: SVGElement, id: number, parent: number | null, depth: number) => void) => {
  let id = 0;
  const walk = (element: SVGElement, parent: number | null, depth: number) => {
    for (const child of children(element).reverse()) {
      const childId = ++id;
      visit(child, childId, parent, depth);
      if (containers.has(child.localName)) walk(child, childId, depth + 1);
    }
  };
  walk(root, null, 0);
};

export const openSvgLayers = async (image: CanvasImage): Promise<SvgLayerDocument> => {
  if (!isSvgImage(image)) throw new Error('Select an SVG image.');
  const source = await getSvgSource(image);
  const root = parseSvg(decodeSvgBytes(await readBlobBytes(source.file)));
  const rules = styleRules(root);
  const layers: SvgLayer[] = [];
  walkLayers(root, (node, id, parent, depth) => layers.push(describe(node, id, parent, depth, rules)));
  return { source, root, rules, layers, xml: serializeSvgLayers(root) };
};

const moveInStack = (node: SVGElement, direction: 'forward' | 'backward') => {
  const siblings = children(node.parentElement!);
  const other = siblings[siblings.indexOf(node) + (direction === 'forward' ? 1 : -1)];
  if (!other) throw new Error('The layer is already at the edge of its group.');
  if (direction === 'forward') other.after(node);
  else other.before(node);
};

const editElement = (node: SVGElement, layer: SvgLayer, change: SvgLayerEdit, rules: CSSStyleRule[]) => {
  if (change.text !== undefined) {
    if (layer.text === undefined) throw new Error('Choose a text layer without nested spans.');
    const nodes = textNodes(node);
    const next = node.ownerDocument.createTextNode(change.text);
    if (nodes.length) nodes[0].before(next);
    else node.append(next);
    nodes.forEach(child => child.remove());
  }
  for (const key of ['fill', 'stroke'] as const) {
    const color = change[key];
    if (color === undefined) continue;
    if (layer[key] === undefined || !/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Choose a paintable layer and a six-digit hex color.');
    node.style.setProperty(key, color, 'important');
  }
  if (change.opacity !== undefined) {
    if (!Number.isFinite(change.opacity) || change.opacity < 0 || change.opacity > 1) throw new Error('Opacity must be between zero and one.');
    node.style.setProperty('opacity', String(change.opacity), 'important');
  }
  if (change.visible !== undefined) {
    node.style.setProperty('display', change.visible ? 'inline' : 'none', 'important');
    if (change.visible && property(node, 'visibility', rules) === 'hidden') node.style.setProperty('visibility', 'visible', 'important');
  }
  const { dx = 0, dy = 0 } = change;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw new Error('Invalid SVG displacement.');
  if (dx || dy) {
    if (!layer.movable) throw new Error('Move the parent text layer instead.');
    if (node.localName === 'tspan') {
      for (const [key, value] of [['dx', dx], ['dy', dy]] as const) {
        if (!value) continue;
        const [first, ...rest] = spanOffsets(node, key);
        node.setAttribute(key, [Number(first) + value, ...rest].join(' '));
      }
    } else if (node.style.transform && node.style.transform !== 'none') {
      node.style.setProperty('transform', `translate(${dx}px, ${dy}px) ${node.style.transform}`, 'important');
    } else {
      node.setAttribute('transform', `translate(${dx} ${dy}) ${node.getAttribute('transform') ?? ''}`.trim());
    }
  }
  if (change.order) moveInStack(node, change.order);
};

export const renderSvgLayers = (doc: SvgLayerDocument, edits: readonly SvgLayerEdit[]) => {
  const root = doc.root.cloneNode(true) as SVGSVGElement;
  const nodes: SVGElement[] = [];
  walkLayers(root, node => nodes.push(node));
  const layers = doc.layers.slice();
  for (const change of edits) {
    const node = nodes[change.id - 1];
    if (!node) throw new Error('Unknown SVG layer. List the current layers first.');
    const layer = doc.layers[change.id - 1];
    editElement(node, layer, change, doc.rules);
    layers[change.id - 1] = describe(node, layer.id, layer.parent, layer.depth, doc.rules);
  }
  if (edits.some(change => change.order)) {
    const byNode = new Map(nodes.map((node, i) => [node, layers[i]]));
    walkLayers(root, (node, id) => { layers[id - 1] = byNode.get(node)!; });
  }
  return { root, nodes, layers, xml: edits.length ? serializeSvgLayers(root) : doc.xml };
};

export const serializeSvgLayers = (root: SVGSVGElement) => new XMLSerializer().serializeToString(root);

export const prepareSvgLayerEdit = async (image: CanvasImage, doc: SvgLayerDocument, scene: ReturnType<typeof renderSvgLayers>): Promise<CanvasImage> => {
  const { xml } = scene;
  if (xml === doc.xml) throw new Error('No SVG layers changed.');
  const source = doc.source;
  const edited = new File([xml], source.file.name, { type: SVG_MIME_TYPE });
  const output = source.cropped
    ? await wrapSvgCrop({ ...source, file: edited }, image.naturalWidth, image.naturalHeight, image.file.name)
    : edited;
  const file = new File([output], image.file.name, {
    type: SVG_MIME_TYPE, lastModified: Math.max(Date.now(), image.file.lastModified + 1),
  });
  const element = await loadImageFromBlob(file);
  return { ...image, element, file, metadata: { ...image.metadata, source: 'derived', revision: crypto.randomUUID() } };
};
