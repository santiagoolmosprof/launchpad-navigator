import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

/**
 * Comentarios anclados comunes a Folio y Guion.
 *
 * El ancla no vive en el contenido (Guion no admite marcas y así el texto exportado queda
 * limpio): es un rango {from, to} que un plugin de ProseMirror mantiene al día con cada
 * transacción y dibuja con decoraciones. Junto al rango se guarda el texto citado; si el
 * contenido se reemplaza entero (cargar, restaurar una versión, cambios hechos desde otra
 * vista), el ancla se recoloca buscando esa cita, y si ya no existe el comentario queda
 * «huérfano» pero no se pierde.
 */
export interface CommentReply { id: string; author: string; date: string; text: string }
export interface DocComment {
  id: string;
  author: string;
  date: string;
  text: string;
  /** Texto comentado (para recolocar el ancla y mostrarlo en el panel). */
  quote: string;
  from: number;
  to: number;
  /** El texto comentado ya no está en el documento. */
  orphan?: boolean;
  resolved?: boolean;
  replies: CommentReply[];
}
export type Anchor = { from: number; to: number; quote: string; orphan?: boolean };
type State = { anchors: Map<string, Anchor & { resolved?: boolean }>; active: string | null; changed: boolean };

export const commentsKey = new PluginKey<State>("suiteComments");

export interface CommentsOptions {
  /** Las anclas se movieron por una edición: la app las guarda con el documento. */
  onAnchors: (anchors: Record<string, Anchor>) => void;
  /** Se hizo clic en un texto comentado. */
  onActivate: (id: string | null) => void;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    suiteComments: {
      /** Sustituye las anclas (al cargar o al cambiar la lista de comentarios). */
      setComments: (list: DocComment[]) => ReturnType;
      setActiveComment: (id: string | null) => ReturnType;
    };
  }
}

/** Texto plano del documento con su correspondencia a posiciones (bloques separados por \n). */
function textIndex(doc: PMNode) {
  let text = "";
  const pos: number[] = [];
  let first = true;
  doc.descendants((node, p) => {
    if (node.isTextblock) {
      if (!first) { text += "\n"; pos.push(-1); }
      first = false;
      node.forEach((child, off) => {
        if (child.isText) for (let i = 0; i < child.text!.length; i++) { text += child.text![i]; pos.push(p + 1 + off + i); }
      });
      return false;
    }
    return true;
  });
  return { text, pos };
}

/** Busca la cita en el documento; si hay varias, la más cercana a `near`. */
export function findQuote(doc: PMNode, quote: string, near: number): { from: number; to: number } | null {
  if (!quote) return null;
  const { text, pos } = textIndex(doc);
  let best: { from: number; to: number } | null = null;
  for (let i = text.indexOf(quote); i >= 0; i = text.indexOf(quote, i + 1)) {
    const from = pos[i];
    const last = pos[i + quote.length - 1];
    if (from < 0 || last < 0) continue;
    const r = { from, to: last + 1 };
    if (!best || Math.abs(r.from - near) < Math.abs(best.from - near)) best = r;
  }
  return best;
}

const quoteAt = (doc: PMNode, from: number, to: number) => doc.textBetween(from, to, "\n");

function locate(doc: PMNode, a: Anchor): Anchor {
  const size = doc.content.size;
  if (!a.orphan && a.from >= 0 && a.to <= size && a.from < a.to && quoteAt(doc, a.from, a.to) === a.quote) return { ...a, orphan: false };
  const hit = findQuote(doc, a.quote, a.from);
  return hit ? { ...a, ...hit, orphan: false } : { ...a, from: 0, to: 0, orphan: true };
}

/** ¿La transacción reemplazó el documento entero (setContent)? Entonces las posiciones no sirven. */
function replacedAll(tr: Transaction) {
  const size = tr.before.content.size;
  return tr.mapping.maps.some((m) => { let all = false; m.forEach((os, oe) => { if (os <= 1 && oe >= size - 1) all = true; }); return all; });
}

function mapAnchors(tr: Transaction, prev: State["anchors"]) {
  const next: State["anchors"] = new Map();
  const whole = replacedAll(tr);
  let changed = false;
  for (const [id, a] of prev) {
    let n: Anchor;
    if (whole) n = locate(tr.doc, a);
    else if (a.orphan) n = a;
    else {
      const s = tr.mapping.map(a.from, 1);
      const e = tr.mapping.map(a.to, -1);
      // Si se borró todo el texto comentado, el comentario queda huérfano (no se recoloca en otra parte).
      n = s < e ? { ...a, from: s, to: e, quote: quoteAt(tr.doc, s, e) } : { ...a, from: 0, to: 0, orphan: true };
    }
    changed ||= n.from !== a.from || n.to !== a.to || n.quote !== a.quote || !!n.orphan !== !!a.orphan;
    next.set(id, { ...n, resolved: a.resolved });
  }
  return { next, changed };
}

export const Comments = Extension.create<CommentsOptions>({
  name: "suiteComments",
  addOptions() { return { onAnchors: () => {}, onActivate: () => {} }; },
  addCommands() {
    return {
      setComments: (list) => ({ tr, dispatch }) => {
        if (dispatch) tr.setMeta(commentsKey, { set: list }).setMeta("addToHistory", false);
        return true;
      },
      setActiveComment: (id) => ({ tr, dispatch }) => {
        if (dispatch) tr.setMeta(commentsKey, { active: id }).setMeta("addToHistory", false);
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    const opts = this.options;
    let timer: ReturnType<typeof setTimeout> | undefined;
    return [new Plugin<State>({
      key: commentsKey,
      state: {
        init: () => ({ anchors: new Map(), active: null, changed: false }),
        apply(tr, prev, _old, state: EditorState) {
          const meta = tr.getMeta(commentsKey) as { set?: DocComment[]; active?: string | null } | undefined;
          if (meta?.set) {
            const anchors: State["anchors"] = new Map();
            for (const c of meta.set) anchors.set(c.id, { ...locate(state.doc, c), resolved: c.resolved });
            return { anchors, active: prev.active && anchors.has(prev.active) ? prev.active : null, changed: false };
          }
          let { anchors, changed } = { anchors: prev.anchors, changed: false };
          if (tr.docChanged && anchors.size) { const m = mapAnchors(tr, anchors); anchors = m.next; changed = m.changed; }
          return { anchors, active: meta && "active" in meta ? meta.active ?? null : prev.active, changed };
        },
      },
      view: () => ({
        update(view) {
          const st = commentsKey.getState(view.state);
          if (!st?.changed) return;
          clearTimeout(timer);
          timer = setTimeout(() => {
            const cur = commentsKey.getState(view.state);
            if (!cur) return;
            const out: Record<string, Anchor> = {};
            for (const [id, a] of cur.anchors) out[id] = { from: a.from, to: a.to, quote: a.quote, orphan: a.orphan };
            opts.onAnchors(out);
          }, 250);
        },
        destroy() { clearTimeout(timer); },
      }),
      props: {
        decorations(state) {
          const st = commentsKey.getState(state);
          if (!st?.anchors.size) return null;
          const decos: Decoration[] = [];
          for (const [id, a] of st.anchors) {
            if (a.orphan || a.resolved || a.from >= a.to) continue;
            decos.push(Decoration.inline(a.from, a.to, { class: `st-comment${st.active === id ? " is-active" : ""}`, "data-comment-id": id }));
          }
          return DecorationSet.create(state.doc, decos);
        },
        handleClick(view, pos) {
          const st = commentsKey.getState(view.state);
          if (!st?.anchors.size) return false;
          let hit: string | null = null;
          for (const [id, a] of st.anchors) if (!a.orphan && !a.resolved && pos >= a.from && pos <= a.to) { hit = id; break; }
          if (hit !== st.active) { view.dispatch(view.state.tr.setMeta(commentsKey, { active: hit }).setMeta("addToHistory", false)); opts.onActivate(hit); }
          return false;
        },
      },
    })];
  },
});

/** Aplica las anclas que devuelve el plugin a la lista de comentarios (sin crear objetos nuevos si no cambian). */
export function mergeAnchors(list: DocComment[], anchors: Record<string, Anchor>): DocComment[] {
  let changed = false;
  const out = list.map((c) => {
    const a = anchors[c.id];
    if (!a || (a.from === c.from && a.to === c.to && a.quote === c.quote && !!a.orphan === !!c.orphan)) return c;
    changed = true;
    return { ...c, from: a.from, to: a.to, quote: a.quote, orphan: a.orphan || undefined };
  });
  return changed ? out : list;
}

/** Saneado al leer de disco o de un .atelier. */
export function cleanComments(v: unknown): DocComment[] {
  if (!Array.isArray(v)) return [];
  const s = (x: unknown, max = 4000) => (typeof x === "string" ? x.slice(0, max) : "");
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
  return v.filter((c) => c && typeof c === "object" && typeof c.id === "string").slice(0, 2000).map((c) => ({
    id: s(c.id, 80), author: s(c.author, 80), date: s(c.date, 40), text: s(c.text), quote: s(c.quote, 2000),
    from: n(c.from), to: n(c.to), orphan: c.orphan === true || undefined, resolved: c.resolved === true || undefined,
    replies: Array.isArray(c.replies) ? c.replies.filter((r: unknown) => r && typeof r === "object").slice(0, 200).map((r: Record<string, unknown>) => ({ id: s(r.id, 80) || crypto.randomUUID(), author: s(r.author, 80), date: s(r.date, 40), text: s(r.text) })) : [],
  }));
}

const AUTHOR_KEY = "atelier:author";
export const suiteAuthor = () => { try { return localStorage.getItem(AUTHOR_KEY) || "Yo"; } catch { return "Yo"; } };
export const setSuiteAuthor = (name: string) => { try { localStorage.setItem(AUTHOR_KEY, name.trim().slice(0, 60) || "Yo"); } catch { /* sin almacenamiento */ } };
