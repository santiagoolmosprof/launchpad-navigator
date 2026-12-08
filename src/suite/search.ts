import type { Node as PMNode } from "@tiptap/pm/model";

export interface MatchRange { from: number; to: number }
export interface SearchOptions {
  matchCase?: boolean;
  wholeWord?: boolean;
  /** Solo busca en los párrafos que cumplan la condición (p. ej. un tipo de elemento de guion). */
  filter?: (node: PMNode) => boolean;
}

const WORD = /[\p{L}\p{N}_]/u;

/**
 * Busca texto en un documento de TipTap. El texto se reúne por párrafo, de modo que una
 * coincidencia puede cruzar negritas o cursivas, pero nunca celdas de tabla ni párrafos.
 */
export function searchDocument(doc: PMNode, query: string, opts: SearchOptions = {}): MatchRange[] {
  if (!query) return [];
  const matches: MatchRange[] = [];
  const norm = (s: string) => (opts.matchCase ? s : s.toLocaleLowerCase("es"));
  const q = norm(query);
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    if (opts.filter && !opts.filter(node)) return false;
    const raw = node.textBetween(0, node.content.size, "", "￼");
    const text = norm(raw);
    let index = text.indexOf(q);
    while (index !== -1) {
      const before = raw[index - 1];
      const after = raw[index + q.length];
      if (!opts.wholeWord || ((!before || !WORD.test(before)) && (!after || !WORD.test(after)))) {
        matches.push({ from: pos + 1 + index, to: pos + 1 + index + q.length });
      }
      index = text.indexOf(q, index + Math.max(1, q.length));
    }
    return false;
  });
  return matches;
}
