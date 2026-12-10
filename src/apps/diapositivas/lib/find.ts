/** Buscar y reemplazar en toda la presentación: textos, formas, tablas y notas del orador. */
import type { Deck, El, Slide } from "./model";

export type FindOpts = { matchCase?: boolean; wholeWord?: boolean };
/** Una coincidencia: diapositiva, lugar (elemento, celda o notas) y número de aparición en ese lugar. */
export type Hit = { si: number; el?: string; cell?: [number, number]; notes?: boolean; n: number; text: string };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function pattern(q: string, o: FindOpts): RegExp | null {
  if (!q) return null;
  const body = o.wholeWord ? `(?<![\\p{L}\\p{N}_])${esc(q)}(?![\\p{L}\\p{N}_])` : esc(q);
  return new RegExp(body, `gu${o.matchCase ? "" : "i"}`);
}

/** Recorre los nodos de texto de un HTML; `fn` puede devolver texto nuevo para el nodo. */
function textNodes(html: string, fn: (t: string) => string | void): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  let changed = false;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const out = fn(n.textContent ?? "");
    if (typeof out === "string" && out !== n.textContent) { n.textContent = out; changed = true; }
  }
  return changed ? doc.body.innerHTML : html;
}

const count = (t: string, re: RegExp) => (t.match(re) ?? []).length;

function snippet(t: string, re: RegExp): string {
  re.lastIndex = 0;
  const m = re.exec(t);
  if (!m) return t.slice(0, 60);
  const a = Math.max(0, m.index - 24);
  return `${a ? "…" : ""}${t.slice(a, m.index + m[0].length + 30)}`;
}

function htmlText(html: string): string[] {
  const out: string[] = [];
  textNodes(html, (t) => { out.push(t); });
  return out;
}

export function findAll(deck: Deck, q: string, o: FindOpts): Hit[] {
  const re = pattern(q, o);
  if (!re) return [];
  const hits: Hit[] = [];
  deck.slides.forEach((s, si) => {
    for (const e of s.els) {
      if ((e.kind === "text" || e.kind === "shape") && e.html) {
        let n = 0;
        for (const t of htmlText(e.html)) for (let k = count(t, re); k > 0; k--) hits.push({ si, el: e.id, n: n++, text: snippet(t, re) });
      } else if (e.kind === "table") {
        e.rows.forEach((r, i) => r.forEach((c, j) => { let n = 0; for (let k = count(c, re); k > 0; k--) hits.push({ si, el: e.id, cell: [i, j], n: n++, text: snippet(c, re) }); }));
      }
    }
    let n = 0;
    for (let k = count(s.notes ?? "", re); k > 0; k--) hits.push({ si, notes: true, n: n++, text: snippet(s.notes, re) });
  });
  return hits;
}

/** Reemplaza la aparición `n` (o todas si es -1) en un texto plano. */
function replaceText(t: string, re: RegExp, rep: string, n: number, seen: { i: number }): string {
  return t.replace(re, (m) => { const i = seen.i++; return n === -1 || i === n ? rep : m; });
}

function replaceEl(e: El, re: RegExp, rep: string, hit?: Hit): El {
  if ((e.kind === "text" || e.kind === "shape") && e.html) {
    const seen = { i: 0 };
    return { ...e, html: textNodes(e.html, (t) => replaceText(t, re, rep, hit ? hit.n : -1, seen)) } as El;
  }
  if (e.kind === "table") {
    return { ...e, rows: e.rows.map((r, i) => r.map((c, j) => (!hit || (hit.cell && hit.cell[0] === i && hit.cell[1] === j) ? replaceText(c, re, rep, hit ? hit.n : -1, { i: 0 }) : c))) };
  }
  return e;
}

/** Reemplaza una coincidencia concreta o, sin `hit`, todas las de la presentación. */
export function replace(deck: Deck, q: string, rep: string, o: FindOpts, hit?: Hit): Deck {
  const re = pattern(q, o);
  if (!re) return deck;
  const slides = deck.slides.map((s: Slide, si): Slide => {
    if (hit && hit.si !== si) return s;
    if (hit?.notes) return { ...s, notes: replaceText(s.notes, re, rep, hit.n, { i: 0 }) };
    const els = s.els.map((e) => (!hit || hit.el === e.id ? replaceEl(e, re, rep, hit) : e));
    return { ...s, els, notes: hit ? s.notes : replaceText(s.notes ?? "", re, rep, -1, { i: 0 }) };
  });
  return { ...deck, slides };
}
