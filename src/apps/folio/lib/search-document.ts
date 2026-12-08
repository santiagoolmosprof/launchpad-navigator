import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

export interface MatchRange { from: number; to: number }

// Text is assembled per paragraph so matches can span bold/italic runs,
// but never cross structural boundaries such as table cells.
export function searchDocument(doc: ProseMirrorNode, query: string): MatchRange[] {
  if (!query) return [];
  const matches: MatchRange[] = [];
  const lower = query.toLocaleLowerCase("es");
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    const text = node.textBetween(0, node.content.size, "", "\ufffc").toLocaleLowerCase("es");
    let index = text.indexOf(lower);
    while (index !== -1) {
      matches.push({from: pos + 1 + index, to: pos + 1 + index + query.length});
      index = text.indexOf(lower, index + query.length);
    }
    return false;
  });
  return matches;
}