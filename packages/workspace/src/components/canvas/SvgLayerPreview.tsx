import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import type { SvgLayerDocument, SvgLayerEdit } from '../../services/svgLayers';
import { SvgInlineText, startInlineText, type InlineTextSession } from './SvgInlineText';
import { movementMatrix, pickLayer, selectedLayerBounds, svgBlob, type SvgScene } from './svgLayerGeometry';

interface Props {
  doc: SvgLayerDocument;
  scene: SvgScene;
  selected: number;
  onSelect: (id: number) => void;
  onEdit: (edit: SvgLayerEdit) => void;
  getOffset: (id: number) => { dx: number; dy: number };
}

interface Drag {
  x: number;
  y: number;
  dx: number;
  dy: number;
  moved: boolean;
  move?: () => void;
}

export function SvgLayerPreview({ doc, scene, selected, onSelect, onEdit, getOffset }: Props) {
  const { t } = useLocale();
  const [editing, setEditing] = useState<InlineTextSession | null>(null);
  const [bounds, setBounds] = useState<Awaited<ReturnType<typeof selectedLayerBounds>>>();
  const [url, setUrl] = useState('');
  const drag = useRef<Drag | null>(null);
  const request = useRef(0);
  useEffect(() => {
    const src = URL.createObjectURL(svgBlob(scene.xml));
    const preload = new Image();
    preload.src = src;
    let active = true;
    void preload.decode().then(() => {
      if (active) setUrl(src);
      else URL.revokeObjectURL(src);
    }, () => URL.revokeObjectURL(src));
    return () => { active = false; request.current++; };
  }, [scene]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const { width, height } = doc.source;
  const inlineLayer = editing && editing.id === selected ? scene.layers.find(layer => layer.id === selected) : null;
  const startDrag = async (start: Drag, rect: DOMRect) => {
    const token = ++request.current;
    const hit = await pickLayer(scene, start.x - rect.left, start.y - rect.top, rect.width, rect.height);
    if (!hit || token !== request.current) return;
    const id = scene.nodes[selected - 1].contains(scene.nodes[hit - 1]) ? selected : hit;
    onSelect(id);
    if (!doc.layers[id - 1].movable) return;
    const offset = getOffset(id);
    const scale = Math.min(rect.width / width, rect.height / height);
    const matrix = movementMatrix(scene, id, width, height).scale(1 / scale);
    start.move = () => {
      const delta = matrix.transformPoint({ x: start.dx, y: start.dy, w: 0 });
      if (Number.isFinite(delta.x) && Number.isFinite(delta.y)) onEdit({
        id, dx: Math.round((offset.dx + delta.x) * 100) / 100, dy: Math.round((offset.dy + delta.y) * 100) / 100,
      });
    };
    start.move();
  };
  const pick = async (image: HTMLImageElement, clientX: number, clientY: number, editText: boolean) => {
    const rect = image.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const token = ++request.current;
    for (const nearText of editText ? [true, false] : [false]) {
      const id = await pickLayer(scene, x, y, rect.width, rect.height, nearText);
      if (!id || token !== request.current) return;
      const text = scene.layers.find(layer => layer.id === id)?.text;
      if (!editText || text === undefined) {
        onSelect(id);
        return;
      }
      const box = await selectedLayerBounds(scene, id, width / height);
      if (!box || token !== request.current) return;
      if (nearText && (x < box.left * rect.width - 3 || x > (box.left + box.width) * rect.width + 3
        || y < box.top * rect.height - 3 || y > (box.top + box.height) * rect.height + 3)) continue;
      onSelect(id);
      setEditing(startInlineText(scene, id, text, box, width, height));
      return;
    }
  };
  useEffect(() => {
    if (inlineLayer) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void selectedLayerBounds(scene, selected, width / height).catch(() => undefined).then(box => {
        if (active) setBounds(box);
      });
    }, 40);
    return () => { active = false; window.clearTimeout(timer); };
  }, [scene, selected, width, height, inlineLayer]);
  return <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-4 bg-gray-950 p-5"
    style={{ backgroundImage: 'radial-gradient(#293345 1px, transparent 1px)', backgroundSize: '18px 18px' }}>
    <div className="relative flex min-h-0 w-full flex-1 items-center justify-center [container-type:size]">
      <div className="relative [container-type:inline-size]" style={{ width: `min(100cqw, ${100 * width / height}cqh)`, aspectRatio: width / height }}>
        {doc.source.cropped && <div aria-hidden="true" className="pointer-events-none absolute z-10 border border-dashed border-white"
          style={{ left: `${doc.source.viewport.x / width * 100}%`, top: `${doc.source.viewport.y / height * 100}%`,
            width: `${doc.source.viewport.width / width * 100}%`, height: `${doc.source.viewport.height / height * 100}%` }} />}
        {bounds && !inlineLayer && <div aria-hidden="true" className="pointer-events-none absolute z-10 border border-sky-400 ring-1 ring-gray-900/40"
          style={{ left: `${bounds.left * 100}%`, top: `${bounds.top * 100}%`, width: `${bounds.width * 100}%`, height: `${bounds.height * 100}%` }} />}
        {url && <img src={url} alt={t('svgEditor.preview')} draggable={false}
          className="h-full w-full touch-none cursor-move select-none rounded-sm shadow-2xl ring-1 ring-white/20"
          onPointerDown={event => {
            if (event.button !== 0 || !event.isPrimary) return;
            request.current++;
            drag.current = { x: event.clientX, y: event.clientY, moved: false, dx: 0, dy: 0 };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            const start = drag.current;
            if (!start || !event.isPrimary) return;
            start.dx = event.clientX - start.x;
            start.dy = event.clientY - start.y;
            if (start.moved) return start.move?.();
            if (Math.hypot(start.dx, start.dy) < 3) return;
            start.moved = true;
            void startDrag(start, event.currentTarget.getBoundingClientRect()).catch(() => undefined);
          }}
          onLostPointerCapture={() => { drag.current = null; }}
          onPointerUp={event => {
            const start = drag.current;
            drag.current = null;
            if (!start || start.moved) return;
            void pick(event.currentTarget, event.clientX, event.clientY, false).catch(() => undefined);
          }}
          onDoubleClick={event => {
            event.preventDefault();
            void pick(event.currentTarget, event.clientX, event.clientY, true).catch(() => undefined);
          }}
        />}
        {editing && inlineLayer && <SvgInlineText session={editing} value={inlineLayer.text}
          onChange={text => onEdit({ id: editing.id, text })} onFinish={() => setEditing(null)} />}
      </div>
    </div>
    <p className="rounded-full bg-gray-900 px-4 py-2 text-center text-xs text-gray-300">{t(inlineLayer ? 'svgEditor.typingHint' : 'svgEditor.hint')}</p>
  </div>;
}
