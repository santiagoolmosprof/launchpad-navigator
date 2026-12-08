import type { BlockType, ScreenplayDocument, ScriptBlock } from './types';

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
}
export interface ScriptPage { label: string; lines: PageLine[]; changed: boolean }
export const PAGE_LINES = 55;
const hidden = new Set<BlockType>(['section', 'synopsis', 'note']);
const spaced = new Set<BlockType>(['sceneHeading', 'action', 'character', 'transition', 'shot', 'sound', 'music']);

/** Ancho de línea (en caracteres de Courier 12 pt) de cada elemento. El editor usa los mismos anchos en ch. */
export function blockWidth(type: BlockType): number {
  return type === 'dialogue' ? 35 : type === 'parenthetical' ? 25 : type === 'character' ? 38 : type === 'transition' ? 20 : 60;
}

/** Líneas de un bloque con la posición (en el texto) donde empieza cada una. */
export function wrapBlockOffsets(block: Pick<ScriptBlock, 'type' | 'text'>): { text: string; start: number }[] {
  const width = blockWidth(block.type);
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

export function wrapBlock(block: Pick<ScriptBlock, 'type' | 'text'>): string[] {
  return wrapBlockOffsets(block).map(l => l.text);
}

function suffix(index: number): string {
  let n = index + 1; let text = '';
  while (n > 0) { n -= 1; text = String.fromCharCode(65 + n % 26) + text; n = Math.floor(n / 26); }
  return text;
}

// Pure fixed-width pagination: the underlying blocks are never split or mutated.
export function paginateBlocks(blocks: ScriptBlock[]): ScriptPage[] {
  const pages: ScriptPage[] = [{ label: '1', lines: [], changed: false }];
  let page = pages[0];
  let character = '';
  const nextPage = () => { page = { label: String(pages.length + 1), lines: [], changed: false }; pages.push(page); };
  const line = (block: ScriptBlock, text: string, first: boolean, continuation = false, at?: { line: number; start: number }) => {
    if (!page) return;
    page.lines.push({ blockId: block.id, type: block.type, text, first, ...(continuation ? { continuation: true } : {}), ...(at ?? { line: -1 }) });
  };
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index]; if (!block || hidden.has(block.type)) continue;
    if (block.type === 'pageBreak') { if (page?.lines.length) nextPage(); continue; }
    const wrapped = wrapBlockOffsets(block);
    const lines = wrapped.map(l => l.text);
    const following = blocks[index + 1];
    const spacing = spaced.has(block.type) && (page?.lines.length || 0) > 0 ? 1 : 0;
    // Keep scene headings and character / parenthetical cues with their following text.
    let reserve = 0;
    if (block.type === 'sceneHeading') reserve = 2;
    if (block.type === 'character') reserve = following?.type === 'parenthetical' ? wrapBlock(following).length + 1 : 1;
    if (block.type === 'parenthetical') reserve = 1;
    // El diálogo puede partirse con (MORE) si caben al menos dos líneas; el resto de elementos necesita cuatro.
    const minLines = block.type === 'dialogue' ? Math.min(lines.length, lines.length > 2 ? 3 : 2) : Math.min(lines.length, 4);
    if ((page?.lines.length || 0) + spacing + minLines + reserve > PAGE_LINES) {
      // Si el bloque es diálogo o acotación, el nombre del personaje (y su acotación) pasan con él.
      const carried: PageLine[] = [];
      if ((block.type === 'dialogue' || block.type === 'parenthetical') && page) {
        let k = index - 1;
        const cueIds = new Set<string>();
        while (k >= 0 && (blocks[k]?.type === 'parenthetical' || blocks[k]?.type === 'character')) { cueIds.add(blocks[k]!.id); if (blocks[k]!.type === 'character') break; k -= 1; }
        while (page.lines.length && cueIds.has(page.lines[page.lines.length - 1]!.blockId)) carried.unshift(page.lines.pop()!);
        if (carried.length && page.lines.length && page.lines[page.lines.length - 1]!.text === '' && page.lines[page.lines.length - 1]!.line === -1) page.lines.pop();
        if (!page.lines.length) { page.lines.push(...carried); carried.length = 0; }
      }
      nextPage();
      if (carried.length && page) { if (carried[0]!.text === '' ) carried.shift(); page.lines.push(...carried); }
    }
    if (spaced.has(block.type) && page?.lines.length) line(block, '', false);
    if (block.type === 'character') character = block.text;
    for (let i = 0; i < lines.length; i += 1) {
      if (page && page.lines.length >= PAGE_LINES - (block.type === 'dialogue' && i < lines.length - 1 ? 1 : 0)) {
        if (block.type === 'dialogue') line(block, '(MORE)', false, true);
        nextPage();
        if (block.type === 'dialogue' && character) {
          const cue: ScriptBlock = { ...block, type: 'character' };
          line(cue, `${character.replace(/\s*\(CONT'D\)$/, '')} (CONT'D)`, false, true);
        }
      }
      line(block, lines[i] || '', i === 0, false, { line: i, start: wrapped[i]?.start ?? 0 });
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
  const changed = revisionChangedIds(doc);
  const revision = doc.revisions.find(round => round.id === doc.activeRevisionId);
  let pages: ScriptPage[];
  if (doc.pagesLocked && revision) {
    const baseline = paginateBlocks(doc.lockedPageBaseline || revision.baseline);
    const originalPage = new Map<string, number>();
    baseline.forEach((page, i) => page.lines.forEach(line => { if (!originalPage.has(line.blockId)) originalPage.set(line.blockId, i); }));
    const buckets: ScriptBlock[][] = baseline.map(() => []);
    let previous = 0;
    doc.blocks.forEach(block => {
      previous = originalPage.get(block.id) ?? previous;
      buckets[previous]?.push(block);
    });
    pages = buckets.flatMap((blocks, index) => paginateBlocks(blocks).map((page, overflow) => ({ ...page, label: `${index + 1}${overflow ? suffix(overflow - 1) : ''}` })));
  } else pages = paginateBlocks(doc.blocks);
  const currentIds = new Set(doc.blocks.map(block => block.id));
  const deletedPages = new Set<string>();
  if (revision) paginateBlocks(revision.baseline).forEach(page => {
    if (page.lines.some(line => !currentIds.has(line.blockId))) deletedPages.add(page.label);
  });
  return pages.map(page => ({ ...page, changed: page.lines.some(line => changed.has(line.blockId)) || deletedPages.has(page.label) }));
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