import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { textMatrix, type selectedLayerBounds, type SvgScene } from './svgLayerGeometry';

export interface InlineTextSession {
  id: number;
  original: string;
  style: CSSProperties;
}

const inherited = (node: Element, property: string): string => {
  for (let current: Element | null = node; current instanceof SVGElement; current = current.parentElement) {
    const value = current.style.getPropertyValue(property) || current.getAttribute(property);
    if (value && value !== 'inherit') return value;
  }
  return '';
};

export function startInlineText(
  scene: SvgScene, id: number, original: string, bounds: NonNullable<Awaited<ReturnType<typeof selectedLayerBounds>>>,
  width: number, height: number,
): InlineTextSession {
  const node = scene.nodes[id - 1];
  const fontFamily = inherited(node, 'font-family') || 'serif';
  const fontWeight = inherited(node, 'font-weight') || 'normal';
  const fontStyle = inherited(node, 'font-style') || 'normal';
  const anchor = inherited(node, 'text-anchor');
  const align = anchor === 'middle' ? 0.5 : anchor === 'end' ? 1 : 0;
  const matrix = textMatrix(scene, id, width, height);
  const size = parseFloat(inherited(node, 'font-size')) || 16;
  const spacing = parseFloat(inherited(node, 'letter-spacing')) || 0;
  const context = document.createElement('canvas').getContext('2d')!;
  context.font = `${fontStyle} ${fontWeight} ${size}px ${fontFamily}`;
  context.letterSpacing = `${spacing}px`;
  const metrics = context.measureText(original);
  const inkWidth = metrics.actualBoundingBoxRight + metrics.actualBoundingBoxLeft;
  const inkHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
  const expectedWidth = Math.abs(matrix.a) * inkWidth + Math.abs(matrix.c) * inkHeight;
  const expectedHeight = Math.abs(matrix.b) * inkWidth + Math.abs(matrix.d) * inkHeight;
  const scale = Math.max(bounds.width * width, bounds.height * height) / (Math.max(expectedWidth, expectedHeight) || 1);
  const centerOffset = metrics.width * align - (metrics.actualBoundingBoxRight - metrics.actualBoundingBoxLeft) / 2;
  const left = (bounds.left + bounds.width / 2) + matrix.a * centerOffset * scale / width;
  const top = (bounds.top + bounds.height / 2) + matrix.b * centerOffset * scale / height;
  return {
    id, original,
    style: {
      left: `${left * 100}%`, top: `${top * 100}%`,
      fontFamily, fontWeight, fontStyle, letterSpacing: `${spacing / size}em`,
      fontSize: `${size * scale / width * 100}cqw`,
      transformOrigin: `${align * 100}% 50%`,
      transform: `translate(${-100 * align}%, -50%) matrix(${matrix.a}, ${matrix.b}, ${matrix.c}, ${matrix.d}, 0, 0)`,
    },
  };
}

export function SvgInlineText({ session, value, onChange, onFinish }: {
  session: InlineTextSession;
  value: string;
  onChange: (value: string) => void;
  onFinish: () => void;
}) {
  const { t } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, []);
  return <input ref={input} value={value} aria-label={t('svgEditor.inlineText')} spellCheck={false} autoComplete="off"
    className="absolute z-20 min-w-[0.3em] appearance-none rounded-sm border-0 bg-transparent p-0 leading-none text-transparent caret-blue-500 outline-2 outline-sky-400 selection:bg-blue-400/40 selection:text-transparent [field-sizing:content]"
    style={session.style}
    onChange={event => onChange(event.currentTarget.value)}
    onBlur={onFinish}
    onKeyDown={event => {
      event.stopPropagation();
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      if (event.key !== 'Enter' && event.key !== 'Escape') return;
      event.preventDefault();
      if (event.key === 'Escape') onChange(session.original);
      onFinish();
    }}
  />;
}
