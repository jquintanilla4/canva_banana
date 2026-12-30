import { serializeSvgLayers, type renderSvgLayers } from '../../services/svgLayers';
import { loadImageFromBlob } from '../../services/mediaService';
import { SVG_MIME_TYPE } from '../../services/svgMedia';

export type SvgScene = ReturnType<typeof renderSvgLayers>;
export const svgBlob = (xml: string) => new Blob([xml], { type: SVG_MIME_TYPE });

const isolate = (scene: SvgScene) => {
  const parents = new Set(scene.layers.map(layer => layer.parent));
  const leaves = scene.layers.filter(layer => !parents.has(layer.id));
  const root = scene.root.cloneNode(true) as SVGSVGElement;
  const clones = new Map<Element, SVGElement>();
  const originals = scene.root.querySelectorAll('*');
  root.querySelectorAll('*').forEach((node, i) => {
    if (node instanceof SVGElement) clones.set(originals[i], node);
  });
  const uses = root.querySelectorAll('use');
  if (uses.length) {
    const sources = new Map(scene.nodes.filter(node => node.id).map(node => [`#${node.id}`, node]));
    const defs = root.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const copies = new Map<SVGElement, string>();
    for (const use of uses) {
      const source = sources.get(use.getAttribute('href') ?? use.getAttribute('xlink:href') ?? '');
      if (!source) continue;
      if (!copies.has(source)) {
        const copy = source.cloneNode(true) as SVGElement;
        copy.id = `svg-hit-test-${copies.size}`;
        defs.append(copy);
        copies.set(source, copy.id);
      }
      use.setAttribute('href', `#${copies.get(source)}`);
    }
    if (defs.childElementCount) root.append(defs);
  }
  const targets = leaves.map(layer => clones.get(scene.nodes[layer.id - 1])!);
  const styles = targets.map(node => node.getAttribute('style'));
  const paint = (include: (index: number) => boolean) => {
    targets.forEach((node, i) => {
      const style = styles[i];
      if (!include(i)) node.style.setProperty('opacity', '0', 'important');
      else if (style === null) node.removeAttribute('style');
      else node.setAttribute('style', style);
    });
    return loadImageFromBlob(svgBlob(serializeSvgLayers(root)));
  };
  return { leaves, paint };
};

export const selectedLayerBounds = async (scene: SvgScene, selected: number, aspect: number) => {
  const canvas = document.createElement('canvas');
  const width = canvas.width = Math.max(1, Math.round(800 * Math.min(1, aspect)));
  const height = canvas.height = Math.max(1, Math.round(800 / Math.max(1, aspect)));
  const context = canvas.getContext('2d');
  if (!context) return;
  const { leaves, paint } = isolate(scene);
  const node = scene.nodes[selected - 1];
  const image = await paint(i => node.contains(scene.nodes[leaves[i].id - 1]));
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  let left = width, top = height, right = 0, bottom = 0;
  for (let i = 0; i < width * height; i++) {
    if (!pixels[4 * i + 3]) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 1);
  }
  if (right <= left) return;
  return { left: left / width, top: top / height, width: (right - left) / width, height: (bottom - top) / height };
};

export const pickLayer = async (scene: SvgScene, x: number, y: number, width: number, height: number, nearText = false) => {
  const canvas = document.createElement('canvas');
  const radius = nearText ? 24 : 0;
  const halfHeight = nearText ? 3 : 0;
  canvas.width = 2 * radius + 1;
  canvas.height = 2 * halfHeight + 1;
  const context = canvas.getContext('2d');
  if (!context) return;
  const { leaves, paint } = isolate(scene);
  const painted = async (start: number, end: number) => {
    const draw = async (onlyText: boolean) => {
      const image = await paint(i => i >= start && i < end && (!onlyText || leaves[i].text !== undefined));
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, radius - x, halfHeight - y, width, height);
    };
    await draw(false);
    if (context.getImageData(radius, halfHeight, 1, 1).data[3]) return true;
    if (!nearText) return false;
    const range = leaves.slice(start, end);
    if (!range.some(layer => layer.text !== undefined)) return false;
    if (range.some(layer => layer.text === undefined)) await draw(true);
    return context.getImageData(0, 0, canvas.width, canvas.height).data.some((value, i) => i % 4 === 3 && value > 0);
  };
  let start = 0;
  let end = leaves.length;
  if (!end || !await painted(start, end)) return;
  while (end - start > 1) {
    const middle = Math.floor((start + end) / 2);
    if (await painted(start, middle)) end = middle;
    else start = middle;
  }
  return leaves[start].id;
};

const viewportLength = (length: SVGLength, available: number) =>
  length.unitType === SVGLength.SVG_LENGTHTYPE_PERCENTAGE ? length.valueInSpecifiedUnits * available / 100 : length.value;

const layerMatrix = (scene: SvgScene, selected: number, width: number, height: number, includeSelf: boolean) => {
  let matrix = new DOMMatrix();
  const parents: SVGGraphicsElement[] = [];
  const node = scene.nodes[selected - 1];
  let parent: Element | null = includeSelf ? node : node?.parentElement;
  while (parent instanceof SVGGraphicsElement) {
    parents.unshift(parent);
    parent = parent.parentElement;
  }
  for (const group of parents) {
    const transforms = group.transform.baseVal;
    for (let i = 0; i < transforms.numberOfItems; i++) matrix = matrix.multiply(transforms.getItem(i).matrix);
    if (group instanceof SVGSVGElement) {
      if (group !== scene.root) {
        width = viewportLength(group.width.baseVal, width);
        height = viewportLength(group.height.baseVal, height);
      }
      const box = group.viewBox.baseVal;
      if (!box.width || !box.height) continue;
      const ratio = group.preserveAspectRatio.baseVal;
      const sx = width / box.width;
      const sy = height / box.height;
      const uniform = ratio.meetOrSlice === 2 ? Math.max(sx, sy) : Math.min(sx, sy);
      matrix = ratio.align === 1 ? matrix.scale(sx, sy) : matrix.scale(uniform);
      width = box.width;
      height = box.height;
    }
  }
  return matrix;
};

export const movementMatrix = (scene: SvgScene, selected: number, width: number, height: number) =>
  layerMatrix(scene, selected, width, height, false).inverse();

export const textMatrix = (scene: SvgScene, selected: number, width: number, height: number) =>
  layerMatrix(scene, selected, width, height, true);
