import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FiEye, FiEyeOff, FiType, FiImage, FiSquare } from 'react-icons/fi';
import type { CanvasImage } from '../../types';
import { useLocale } from '../../localization/LocaleProvider';
import {
  openSvgLayers, prepareSvgLayerEdit, renderSvgLayers,
  type SvgLayer, type SvgLayerDocument, type SvgLayerEdit,
} from '../../services/svgLayers';
import { LayersIcon, LayerUpIcon, LayerDownIcon } from '../Icons';
import { SvgLayerPreview } from './SvgLayerPreview';

interface Props {
  image: CanvasImage;
  onClose: () => void;
  onApply: (edited: CanvasImage) => void;
}

const button = 'rounded-md bg-gray-800 px-3 py-2 text-sm text-gray-200 hover:bg-gray-700 disabled:opacity-40';
const field = 'min-w-0 rounded-md border border-gray-700 bg-gray-950 px-2 py-1.5 text-sm text-white focus:border-blue-400 focus:outline-none';

const colorValue = (value: string) => {
  if (/^#[a-f0-9]{6}$/i.test(value)) return value;
  const context = document.createElement('canvas').getContext('2d');
  if (context && value) {
    context.fillStyle = value;
    if (typeof context.fillStyle === 'string' && context.fillStyle.startsWith('#')) return context.fillStyle;
  }
  return '#000000';
};

interface LayerRowProps {
  layer: SvgLayer;
  selected: boolean;
  select: (id: number) => void;
  edit: (change: SvgLayerEdit) => void;
}

const LayerRow = memo(function LayerRow({ layer, selected, select, edit }: LayerRowProps) {
  const { t } = useLocale();
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (selected) active.current?.scrollIntoView?.({ block: 'nearest' }); }, [selected]);
  const name = layer.name || t('svgEditor.layer', { number: layer.id });
  const Icon = layer.text !== undefined ? FiType : layer.kind === 'image' ? FiImage : layer.kind === 'g' ? LayersIcon : FiSquare;
  return <div className={`flex items-center rounded-md text-sm ${selected ? 'bg-blue-600/30 text-blue-100' : 'text-gray-200 hover:bg-gray-800'}`}>
    <button type="button" ref={active} aria-pressed={selected}
      style={{ paddingLeft: 10 + Math.min(layer.depth, 6) * 14 }} title={name}
      className={`flex min-w-0 flex-1 items-center gap-2 py-2 text-left ${layer.visible ? '' : 'opacity-50'}`}
      onClick={() => select(layer.id)}>
      <Icon className="size-4 shrink-0" /><span className="truncate">{name}</span>
    </button>
    <button type="button" className="rounded p-2 text-gray-400 hover:text-white"
      aria-label={t(layer.visible ? 'svgEditor.hide' : 'svgEditor.show', { name })}
      onClick={() => edit({ id: layer.id, visible: !layer.visible })}>
      {layer.visible ? <FiEye /> : <FiEyeOff />}
    </button>
  </div>;
});

function LayerWorkspace({ image, doc, onApply, onClose }: Props & { doc: SvgLayerDocument }) {
  const { t } = useLocale();
  const [selected, select] = useState(doc.layers[0].id);
  const [edits, setEdits] = useState<SvgLayerEdit[]>([]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const scene = useMemo(() => renderSvgLayers(doc, edits), [doc, edits]);
  const layer = scene.layers.find(item => item.id === selected)!;
  const peers = scene.layers.filter(item => item.parent === layer.parent);
  const getOffset = (id: number) => {
    const changes = edits.find(change => change.id === id && !change.order);
    return { dx: changes?.dx ?? 0, dy: changes?.dy ?? 0 };
  };
  const offset = getOffset(selected);
  const changed = scene.xml !== doc.xml;
  const edit = useCallback((change: SvgLayerEdit) => {
    if ((change.dx || change.dy) && !doc.layers[change.id - 1].movable) return;
    setFailed(false);
    setEdits(current => {
      const previous = current.find(item => item.id === change.id && !item.order);
      if (change.text !== undefined && change.text === doc.layers[change.id - 1].text) {
        if (!previous) return current;
        const remaining = { ...previous };
        delete remaining.text;
        return Object.keys(remaining).length === 1
          ? current.filter(item => item !== previous)
          : current.map(item => item === previous ? remaining : item);
      }
      if (!previous || change.order) return [...current, change];
      return current.map(item => item === previous ? { ...item, ...change } : item);
    });
  }, [doc]);
  const apply = async () => {
    setSaving(true);
    try {
      onApply(await prepareSvgLayerEdit(image, doc, scene));
    } catch {
      setFailed(true);
      setSaving(false);
    }
  };
  return <div className="flex h-full min-h-0 flex-col sm:flex-row" inert={saving}>
    <SvgLayerPreview doc={doc} scene={scene} selected={selected} onSelect={select} onEdit={edit} getOffset={getOffset} />
    <aside className="flex max-h-[55%] w-full shrink-0 flex-col overflow-auto border-l border-gray-700 bg-gray-900 sm:max-h-none sm:w-72">
      <div className="flex items-center justify-between border-b border-gray-800 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><LayersIcon className="size-4 text-blue-400" />{t('svgEditor.title')}</h2>
        <span className="rounded bg-gray-800 px-2 text-xs text-gray-300">{scene.layers.length}</span>
      </div>
      <div className="min-h-24 flex-1 overflow-y-auto p-2">
        {scene.layers.map(item => <LayerRow key={item.id} layer={item} selected={selected === item.id} select={select} edit={edit} />)}
      </div>
      <div className="space-y-3 border-t border-gray-700 p-4 text-xs text-gray-300">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate font-semibold text-white">{layer.name || t('svgEditor.layer', { number: layer.id })}</span>
          <div className="flex shrink-0 gap-1">
            {(['forward', 'backward'] as const).map(order => {
              const label = t(order === 'forward' ? 'svgEditor.forward' : 'svgEditor.backward');
              return <button key={order} type="button" aria-label={label} title={label} className={button}
                disabled={layer === (order === 'forward' ? peers[0] : peers.at(-1))}
                onClick={() => edit({ id: selected, order })}>
                {order === 'forward' ? <LayerUpIcon /> : <LayerDownIcon />}
              </button>;
            })}
          </div>
        </div>
        {layer.text !== undefined && <label className="grid gap-1">{t('svgEditor.text')}
          <input className={field} value={layer.text} onChange={event => edit({ id: selected, text: event.target.value })} />
        </label>}
        {layer.fill !== undefined && <div className="grid grid-cols-2 gap-3">
          {(['fill', 'stroke'] as const).map(key => <label key={key} className="flex items-center gap-2">
            <input type="color" className="h-7 w-9 cursor-pointer rounded bg-gray-700 p-0.5"
              value={colorValue(layer[key] ?? '')} onChange={event => edit({ id: selected, [key]: event.target.value })} />
            {t(key === 'fill' ? 'svgEditor.fill' : 'svgEditor.stroke')}
          </label>)}
        </div>}
        <label className="flex items-center gap-2">{t('svgEditor.opacity')}
          <input type="range" min="0" max="100" className="min-w-0 flex-1 accent-blue-500" value={Math.round(layer.opacity * 100)}
            onChange={event => edit({ id: selected, opacity: event.target.valueAsNumber / 100 })} />
          <span className="w-9 text-right tabular-nums">{Math.round(layer.opacity * 100)}%</span>
        </label>
        {layer.movable ? <div className="grid grid-cols-2 gap-3">
          {(['dx', 'dy'] as const).map(axis => <label key={axis} className="grid gap-1">
            {t(axis === 'dx' ? 'svgEditor.dx' : 'svgEditor.dy')}
            <input type="number" step="any" className={field} key={selected} value={offset[axis]} onChange={event => {
              edit({ id: selected, [axis]: event.target.valueAsNumber || 0 });
            }} />
          </label>)}
        </div> : <p>{t('svgEditor.moveParent')}</p>}
        {failed && <p role="alert" className="text-red-300">{t('svgEditor.failed')}</p>}
      </div>
      <div className="flex gap-2 border-t border-gray-800 p-3">
        <button type="button" className={button} disabled={!edits.length} onClick={() => { setEdits([]); setFailed(false); }}>{t('model.label.reset')}</button>
        <button type="button" className={`${button} ml-auto`} onClick={onClose}>{t('common.cancel')}</button>
        <button type="button" className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
          disabled={!changed || saving} onClick={() => void apply()}>{t('svgEditor.apply')}</button>
      </div>
    </aside>
  </div>;
}

export function SvgLayerEditor(props: Props) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [doc, setDoc] = useState<SvgLayerDocument | null>();
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    let active = true;
    void openSvgLayers(props.image).then(result => { if (active) setDoc(result); }, () => { if (active) setDoc(null); });
    return () => { active = false; element.close(); };
  }, [props.image]);
  return <dialog ref={dialog} aria-label={t('svgEditor.title')} onCancel={props.onClose} onKeyDown={event => event.stopPropagation()}
    className="m-auto h-[85%] max-h-[900px] w-[94%] max-w-[1300px] overflow-hidden rounded-xl border border-gray-700 bg-gray-900 p-0 text-white shadow-2xl backdrop:bg-black/70">
    {doc?.layers.length ? <LayerWorkspace {...props} doc={doc} /> : <div className="flex h-full flex-col items-center justify-center gap-4">
      <p>{t(doc === undefined ? 'svgEditor.loading' : doc === null ? 'svgEditor.failed' : 'svgEditor.empty')}</p>
      <button type="button" className={button} onClick={props.onClose}>{t('common.cancel')}</button>
    </div>}
  </dialog>;
}
