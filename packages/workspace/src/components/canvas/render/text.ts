const graphemeSegmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

const splitIntoGraphemes = (word: string): string[] => (
  graphemeSegmenter ? Array.from(graphemeSegmenter.segment(word), part => part.segment) : Array.from(word)
);

const splitLongWord = (context: CanvasRenderingContext2D, word: string, maxWidth: number): string[] => {
  const pieces: string[] = [];
  let piece = '';
  splitIntoGraphemes(word).forEach(grapheme => {
    if (piece && context.measureText(piece + grapheme).width > maxWidth) {
      pieces.push(piece);
      piece = grapheme;
    } else {
      piece += grapheme;
    }
  });
  if (piece) pieces.push(piece);
  return pieces;
};

const getWrappedLines = (context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] => {
  const lines: string[] = [];
  const paragraphs = text.split(/\r?\n/);

  paragraphs.forEach(paragraph => {
    if (paragraph === '') {
      lines.push('');
      return;
    }

    const words = paragraph.split(' ');
    let line = '';

    words.forEach(word => {
      const appendWord = word === '' ? ' ' : `${word} `;
      const testLine = line + appendWord;
      if (context.measureText(testLine).width <= maxWidth) {
        line = testLine;
        return;
      }
      if (line) {
        lines.push(line.trimEnd());
        line = '';
      }
      if (context.measureText(word).width <= maxWidth) {
        line = appendWord;
        return;
      }
      const pieces = splitLongWord(context, word, maxWidth);
      lines.push(...pieces.slice(0, -1));
      line = `${pieces[pieces.length - 1] ?? ''} `;
    });

    if (line) {
      lines.push(line.trimEnd());
    }
  });

  return lines;
};

export const fitTextWithinBox = (
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxHeight: number,
  initialFontSize: number,
  minFontSize = 8,
): { fontSize: number; lineHeight: number; lines: string[] } => {
  const sanitizedText = text.trim();
  if (sanitizedText.length === 0 || maxWidth <= 0 || maxHeight <= 0) {
    const fontSize = Math.max(minFontSize, Math.min(initialFontSize, 16));
    const lineHeight = fontSize * 1.2;
    return { fontSize, lineHeight, lines: [] };
  }

  let fontSize = Math.max(initialFontSize, minFontSize);
  let lines: string[] = [];
  let lineHeight = fontSize * 1.2;
  const minimumFontSize = Math.max(8, minFontSize);

  while (fontSize >= minimumFontSize) {
    context.font = `${fontSize}px sans-serif`;
    lineHeight = fontSize * 1.2;
    lines = getWrappedLines(context, sanitizedText, maxWidth);
    const requiredHeight = lines.length * lineHeight;

    if (requiredHeight <= maxHeight || fontSize === minimumFontSize) {
      return { fontSize, lineHeight, lines };
    }

    fontSize = Math.max(fontSize - 2, minimumFontSize);
  }

  context.font = `${minimumFontSize}px sans-serif`;
  lineHeight = minimumFontSize * 1.2;
  lines = getWrappedLines(context, sanitizedText, maxWidth);
  return { fontSize: minimumFontSize, lineHeight, lines };
};

