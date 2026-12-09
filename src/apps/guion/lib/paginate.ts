import type { BlockType, ScreenplayDocument, ScriptBlock, ScriptFormat } from './types';
import { elementBox, isHidden } from './formats';

export interface PageLine {
  blockId: string;
  type: BlockType;
  text: string;
  first: boolean;
  continuation?: boolean;
  /** Índice de la línea dentro del bloque (-1 para líneas en blanco o de continuación). */
  line?: number;
  /** Posición en el texto del bloque donde empieza la línea. */
  start?: number;
  /** Columna en un diálogo simultáneo: izquierda o derecha. */
  col?: 'l' | 'r';
  /** Línea de la columna derecha que va en la misma fila (diálogo simultáneo). */
  right?: PageLine;
}
export interface ScriptPage { label: string; lines: PageLine[]; changed: boolean }

/** Medidas de página: líneas por página y diálogo a doble espacio (formato multicámara). */
export interface Layout { lines: number; double: boolean; format?: ScriptFormat }
export const PAGE_LINES = 55;
export const LETTER: Layout = { lines: PAGE_LINES, double: false };
export const A4_LINES = 59;
export function layoutOf(doc: Pick<ScreenplayDocument, 'paper' | 'format'>): Layout {
  return { lines: doc.paper === 'a4' ? A4_LINES : PAGE_LINES, double: doc.format === 'multicam', format: doc.format };
}

const hidden = new Set<BlockType>(['section', 'synopsis', 'note']);
const spaced = new Set<BlockType>(['sceneHeading', 'action', 'character', 'transition', 'shot', 'sound', 'music', 'panel', 'caption', 'sfx', 'section']);
const SPEECH = new Set<BlockType>(['parenthetical', 'dialogue']);

/** Ancho de línea (en caracteres de Courier 12 pt) de cada elemento. El editor usa los mismos anchos en ch. */
export function blockWidth(type: BlockType, dual = false, format?: ScriptFormat): number {
  const box = dual ? undefined : elementBox(format, type);
  if (box) return box.width;
  if (dual) return type === 'dialogue' ? 27 : type === 'parenthetical' ? 20 : type === 'character' ? 20 : 27;
  return type === 'dialogue' ? 35 : type === 'parenthetical' ? 25 : type === 'character' ? 38 : type === 'transition' ? 20 : 60;
}

/** Sangría (en caracteres desde el margen de la acción) de cada columna del diálogo simultáneo. */
export const DUAL_INDENT: Record<'l' | 'r', Partial<Record<BlockType, number>>> = {
  l: { character: 9, parenthetical: 4, dialogue: 1 },
  r: { character: 40, parenthetical: 35, dialogue: 32 },
};

/** Líneas de un bloque con la posición (en el texto) donde empieza cada una. */
export function wrapBlockOffsets(block: Pick<ScriptBlock, 'type' | 'text'>, dual = false, format?: ScriptFormat): { text: string; start: number }[] {
  const width = blockWidth(block.type, dual, format);
  const result: { text: string; start: number }[] = [];
  let base = 0;
  for (const paragraph of block.text.split('\n')) {
    let remaining = paragraph;
    let offset = base;
    while (remaining.length > width) {
      // Corta en el último espacio que cabe, como hace el navegador; si no hay, parte la palabra.
      const space = remaining.lastIndexOf(' ', width);
      const cut = space > 0 ? space : width;
      result.push({ text: remaining.slice(0, cut), start: offset });
      const skip = remaining[cut] === ' ' ? 1 : 0;
      remaining = remaining.slice(cut + skip);
      offset += cut + skip;
    }
    result.push({ text: remaining, start: offset });
    base += paragraph.length + 1;
  }
  return result;
}

export function wrapBlock(block: Pick<ScriptBlock, 'type' | 'text'>, dual = false, format?: ScriptFormat): string[] {
  return wrapBlockOffsets(block, dual, format).map(l => l.text);
}

/** Final (exclusivo) de la intervención que empieza en el personaje `i`. */
export function speechEnd(blocks: Pick<ScriptBlock, 'type'>[], i: number): number {
  let j = i + 1;
  while (j < blocks.length && (SPEECH.has(blocks[j]!.type) || hidden.has(blocks[j]!.type))) j += 1;
  return j;
}

/** Filas que ocupa una intervención en una columna de diálogo simultáneo. */
export function speechRows(blocks: Pick<ScriptBlock, 'type' | 'text'>[], from: number, to: number, double = false): number {
  let rows = 0;
  for (let k = from; k < to; k += 1) {
    const b = blocks[k]!;
    if (hidden.has(b.type)) continue;
    const n = wrapBlock(b, true).length;
    rows += b.type === 'dialogue' && double ? n * 2 : n;
  }
  return rows;
}

/** Ids de los bloques que aparecen en una línea (incluida la columna derecha). */
export const lineBlockIds = (l: PageLine) => (l.right ? [l.blockId, l.right.blockId] : [l.blockId]);

function suffix(index: number): string {
  let n = index + 1; let text = '';
  while (n > 0) { n -= 1; text = String.fromCharCode(65 + n % 26) + text; n = Math.floor(n / 26); }
  return text;
}

// Pure fixed-width pagination: the underlying blocks are never split or mutated.
export function paginateBlocks(blocks: ScriptBlock[], layout: Layout = LETTER): ScriptPage[] {
  const MAX = layout.lines;
  const fmt = layout.format;
  const hiddenHere = (t: BlockType) => isHidden(fmt, t);
  const pages: ScriptPage[] = [{ label: '1', lines: [], changed: false }];
  let page = pages[0]!;
  let character = '';
  // Columna del diálogo simultáneo en curso (izquierda) y su personaje.
  let col: 'l' | null = null;
  let leftChar = '';
  const nextPage = () => { page = { label: String(pages.length + 1), lines: [], changed: false }; pages.push(page); };
  const line = (block: ScriptBlock, text: string, first: boolean, continuation = false, at?: { line: number; start: number }) => {
    page.lines.push({ blockId: block.id, type: block.type, text, first, ...(continuation ? { continuation: true } : {}), ...(at ?? { line: -1 }), ...(col ? { col } : {}) });
  };
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index]; if (!block || hiddenHere(block.type)) continue;
    if (col && !SPEECH.has(block.type)) col = null;

    // Columna derecha de un diálogo simultáneo: se coloca junto a la izquierda, en las mismas filas.
    if (block.type === 'character' && block.dual && leftChar) {
      const end = speechEnd(blocks, index);
      let row = page.lines.findIndex(l => l.blockId === leftChar && l.first);
      const rights: PageLine[] = [];
      for (let k = index; k < end; k += 1) {
        const b = blocks[k]!;
        if (hiddenHere(b.type)) continue;
        wrapBlockOffsets(b, true).forEach((w, i) => {
          rights.push({ blockId: b.id, type: b.type, text: w.text, first: i === 0, line: i, start: w.start, col: 'r' });
          if (layout.double && b.type === 'dialogue') rights.push({ blockId: b.id, type: b.type, text: '', first: false, line: -1, col: 'r' });
        });
      }
      if (row >= 0) {
        if (row + rights.length > MAX && row > 0) {
          // La pareja no cabe: pasa entera a la página siguiente.
          const from = row > 0 && page.lines[row - 1]?.text === '' && page.lines[row - 1]?.line === -1 ? row - 1 : row;
          const moved = page.lines.splice(from).filter((l, i) => !(i === 0 && l.text === '' && l.line === -1));
          nextPage();
          page.lines.push(...moved);
          row = 0;
        }
        rights.forEach((r, i) => {
          const at = row + i;
          if (at < page.lines.length) page.lines[at] = { ...page.lines[at]!, right: r };
          else page.lines.push({ blockId: r.blockId, type: r.type, text: '', first: false, line: -1, right: r });
        });
        leftChar = '';
        index = end - 1;
        continue;
      }
      // El personaje izquierdo quedó en otra página: se escribe después, como diálogo normal.
    }
    if (!SPEECH.has(block.type)) leftChar = '';

    if (block.type === 'pageBreak') { if (page.lines.length) nextPage(); continue; }
    if (block.type === 'character') {
      const next = blocks[speechEnd(blocks, index)];
      if (next?.type === 'character' && next.dual) { col = 'l'; leftChar = block.id; }
    }
    const dual = col === 'l';
    const wrapped = wrapBlockOffsets(block, dual, fmt);
    const lines = wrapped.map(l => l.text);
    const double = layout.double && block.type === 'dialogue';
    const rowsOf = (n: number) => (double ? n * 2 : n);
    const following = blocks[index + 1];
    const spacing = spaced.has(block.type) && page.lines.length > 0 ? 1 : 0;
    // Keep scene headings and character / parenthetical cues with their following text.
    let reserve = 0;
    if (block.type === 'sceneHeading' || block.type === 'section' || block.type === 'panel') reserve = 2;
    if (block.type === 'character') reserve = following?.type === 'parenthetical' ? wrapBlock(following, dual, fmt).length + 1 : 1;
    if (block.type === 'parenthetical') reserve = 1;
    // El diálogo puede partirse con (MORE) si caben al menos dos líneas; el resto de elementos necesita cuatro.
    const minLines = block.type === 'dialogue' ? rowsOf(Math.min(lines.length, lines.length > 2 ? 3 : 2)) : Math.min(lines.length, 4);
    if (page.lines.length + spacing + minLines + reserve > MAX) {
      // Si el bloque es diálogo o acotación, el nombre del personaje (y su acotación) pasan con él.
      const carried: PageLine[] = [];
      if (block.type === 'dialogue' || block.type === 'parenthetical') {
        let k = index - 1;
        const cueIds = new Set<string>();
        while (k >= 0 && (blocks[k]?.type === 'parenthetical' || blocks[k]?.type === 'character')) { cueIds.add(blocks[k]!.id); if (blocks[k]!.type === 'character') break; k -= 1; }
        while (page.lines.length && cueIds.has(page.lines[page.lines.length - 1]!.blockId)) carried.unshift(page.lines.pop()!);
        if (carried.length && page.lines.length && page.lines[page.lines.length - 1]!.text === '' && page.lines[page.lines.length - 1]!.line === -1) page.lines.pop();
        if (!page.lines.length) { page.lines.push(...carried); carried.length = 0; }
      }
      nextPage();
      if (carried.length) { if (carried[0]!.text === '') carried.shift(); page.lines.push(...carried); }
    }
    if (spaced.has(block.type) && page.lines.length) line(block, '', false);
    if (block.type === 'character') character = block.text;
    for (let i = 0; i < lines.length; i += 1) {
      if (page.lines.length >= MAX - (block.type === 'dialogue' && i < lines.length - 1 ? rowsOf(1) : 0)) {
        if (block.type === 'dialogue') line(block, '(MORE)', false, true);
        nextPage();
        if (block.type === 'dialogue' && character) {
          const cue: ScriptBlock = { ...block, type: 'character' };
          line(cue, `${character.replace(/\s*\(CONT'D\)$/, '')} (CONT'D)`, false, true);
        }
      }
      line(block, lines[i] || '', i === 0, false, { line: i, start: wrapped[i]?.start ?? 0 });
      if (double) line(block, '', false);
    }
  }
  return pages;
}

export function revisionChangedIds(doc: ScreenplayDocument): Set<string> {
  const revision = doc.revisions.find(round => round.id === doc.activeRevisionId);
  if (!revision) return new Set();
  const baseline = new Map(revision.baseline.map(block => [block.id, block]));
  return new Set(doc.blocks.filter(block => {
    const before = baseline.get(block.id);
    return !before || before.text !== block.text || before.type !== block.type;
  }).map(block => block.id));
}

export function paginateDocument(doc: ScreenplayDocument): ScriptPage[] {
  const layout = layoutOf(doc);
  const changed = revisionChangedIds(doc);
  const revision = doc.revisions.find(round => round.id === doc.activeRevisionId);
  let pages: ScriptPage[];
  if (doc.pagesLocked && revision) {
    const baseline = paginateBlocks(doc.lockedPageBaseline || revision.baseline, layout);
    const originalPage = new Map<string, number>();
    baseline.forEach((page, i) => page.lines.forEach(line => lineBlockIds(line).forEach(id => { if (!originalPage.has(id)) originalPage.set(id, i); })));
    const buckets: ScriptBlock[][] = baseline.map(() => []);
    let previous = 0;
    doc.blocks.forEach(block => {
      previous = originalPage.get(block.id) ?? previous;
      buckets[previous]?.push(block);
    });
    pages = buckets.flatMap((blocks, index) => paginateBlocks(blocks, layout).map((page, overflow) => ({ ...page, label: `${index + 1}${overflow ? suffix(overflow - 1) : ''}` })));
  } else pages = paginateBlocks(doc.blocks, layout);
  const currentIds = new Set(doc.blocks.map(block => block.id));
  const deletedPages = new Set<string>();
  if (revision) paginateBlocks(revision.baseline, layout).forEach(page => {
    if (page.lines.some(line => lineBlockIds(line).some(id => !currentIds.has(id)))) deletedPages.add(page.label);
  });
  return pages.map(page => ({ ...page, changed: page.lines.some(line => lineBlockIds(line).some(id => changed.has(id))) || deletedPages.has(page.label) }));
}

export function sceneNumberMap(doc: ScreenplayDocument): Map<string, string> {
  const headings = doc.blocks.filter(block => block.type === 'sceneHeading');
  if (!doc.sceneNumbersLocked) return new Map(headings.map((block, index) => [block.id, String(index + 1)]));
  const revision = doc.revisions.find(round => round.id === doc.activeRevisionId);
  const original = (doc.lockedSceneBaseline || revision?.baseline || []).filter(block => block.type === 'sceneHeading');
  const baseline = new Map(original.map((block, i) => [block.id, String(i + 1)]));
  const inserted = new Map<string, number>();
  const result = new Map<string, string>();
  let anchor = '0';
  headings.forEach(block => {
    const number = baseline.get(block.id);
    if (number) { anchor = number; result.set(block.id, number); }
    else { const count = inserted.get(anchor) || 0; result.set(block.id, `${anchor}${suffix(count)}`); inserted.set(anchor, count + 1); }
  });
  return result;
}

export function deleteScriptBlock(doc: ScreenplayDocument, id: string): ScreenplayDocument {
  const index = doc.blocks.findIndex(block => block.id === id);
  const target = doc.blocks[index]; if (!target) return doc;
  if (target.type !== 'sceneHeading') return { ...doc, blocks: doc.blocks.filter(block => block.id !== id) };
  let end = doc.blocks.findIndex((block, i) => i > index && block.type === 'sceneHeading');
  if (end < 0) end = doc.blocks.length;
  const retained = doc.sceneNumbersLocked ? [{ ...target, text: 'OMITIDA', omitted: true, changed: true, revision: doc.activeRevisionId }] : [];
  return { ...doc, blocks: [...doc.blocks.slice(0, index), ...retained, ...doc.blocks.slice(end)] };
}