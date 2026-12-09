import { Extension, getHTMLFromFragment, Mark, mergeAttributes, type Editor } from "@tiptap/core";
import { Fragment, Slice, type MarkType, type Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { ReplaceStep, type Mapping } from "@tiptap/pm/transform";

import { tt } from "@/suite/i18n";
/**
 * Control de cambios de Folio (como en Word): con el control activado, lo que se escribe queda
 * marcado como inserción y lo que se borra no desaparece, se marca como eliminación. Cada cambio
 * guarda autor y fecha, y se puede aceptar o rechazar uno a uno o todos a la vez. En el DOCX se
 * exportan como revisiones reales de Word (w:ins / w:del).
 *
 * Funciona sobre las transacciones del usuario: tras cada una, un appendTransaction vuelve a
 * poner el texto borrado (marcado) y marca el insertado. Deshacer, cargar contenido y las
 * operaciones de aceptar/rechazar no se rastrean.
 */
export type ChangeKind = "insertion" | "deletion";
export interface TrackedChange { id: string; kind: ChangeKind; author: string; date: string; text: string; from: number; to: number }

const SKIP = "folioTrackSkip";
/** Marca de párrafo cambiada (Intro o unión de párrafos): vive en el párrafo cuyo final cambia. */
export interface BreakChange { kind: "ins" | "del"; id: string; author: string; date: string }
const BLOCKS = ["paragraph", "heading"];
export const trackKey = new PluginKey("folioTrackChanges");

const changeAttrs = {
  id: { default: "", parseHTML: (el: HTMLElement) => el.getAttribute("data-id") ?? "", renderHTML: (a: Record<string, string>) => ({ "data-id": a.id }) },
  author: { default: "", parseHTML: (el: HTMLElement) => el.getAttribute("data-author") ?? "", renderHTML: (a: Record<string, string>) => ({ "data-author": a.author }) },
  date: { default: "", parseHTML: (el: HTMLElement) => el.getAttribute("data-date") ?? "", renderHTML: (a: Record<string, string>) => ({ "data-date": a.date }) },
};

export const Insertion = Mark.create({
  name: "insertion",
  inclusive: false,
  excludes: "deletion",
  addAttributes: () => changeAttrs,
  parseHTML: () => [{ tag: "ins[data-tc]" }],
  renderHTML: ({ HTMLAttributes }) => ["ins", mergeAttributes(HTMLAttributes, { "data-tc": "", class: "folio-ins", title: tt("Insertado por {0}", HTMLAttributes["data-author"] ?? "") }), 0],
});

export const Deletion = Mark.create({
  name: "deletion",
  inclusive: false,
  excludes: "insertion",
  addAttributes: () => changeAttrs,
  parseHTML: () => [{ tag: "del[data-tc]" }],
  renderHTML: ({ HTMLAttributes }) => ["del", mergeAttributes(HTMLAttributes, { "data-tc": "", class: "folio-del", title: tt("Eliminado por {0}", HTMLAttributes["data-author"] ?? "") }), 0],
});

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    folioTrack: {
      setTrackChanges: (on: boolean) => ReturnType;
      /** Acepta o rechaza un cambio (por id) o todos (sin id). */
      acceptChange: (id?: string) => ReturnType;
      rejectChange: (id?: string) => ReturnType;
    };
  }
}

export interface TrackOptions { author: () => string }
type Storage = { enabled: boolean };
const newId = () => `tc${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Quita del fragmento el texto que ya era una inserción (borrarlo lo elimina de verdad). */
function withoutInsertions(frag: Fragment, ins: MarkType): Fragment {
  const out: PMNode[] = [];
  frag.forEach((n) => {
    if (n.isText) { if (!ins.isInSet(n.marks)) out.push(n); return; }
    out.push(n.copy(withoutInsertions(n.content, ins)));
  });
  return Fragment.from(out);
}
const hasText = (frag: Fragment) => { let t = false; frag.descendants((n) => { if (n.isText && n.text) t = true; return !t; }); return t; };

type Op = { kind: "ins"; from: number; to: number } | { kind: "del"; at: number; slice: Slice; backward: boolean } | { kind: "clear"; at: number };

/** Finales de párrafo dentro de [from, to). */
function blockEnds(doc: PMNode, from: number, to: number) {
  const out: { pos: number; node: PMNode }[] = [];
  doc.nodesBetween(from, to, (n, pos) => {
    if (!n.isTextblock) return true;
    const end = pos + n.nodeSize - 1;
    if (end >= from && end < to) out.push({ pos, node: n });
    return false;
  });
  return out;
}
const isBreak = (b: unknown): b is BreakChange => !!b && typeof b === "object" && "kind" in (b as object);

function collectOps(trs: readonly Transaction[], oldState: EditorState, ins: MarkType): Op[] {
  const ops: Op[] = [];
  const rest = (ti: number, si: number): Mapping[] => {
    const maps: Mapping[] = [trs[ti]!.mapping.slice(si + 1)];
    for (let k = ti + 1; k < trs.length; k++) maps.push(trs[k]!.mapping);
    return maps;
  };
  const through = (maps: Mapping[], pos: number, assoc: number) => maps.reduce((p, m) => m.map(p, assoc), pos);
  trs.forEach((tr, ti) => {
    // Los cambios que llegan de otros colaboradores ya vienen marcados (o no) desde su editor.
    if (!tr.docChanged || tr.getMeta(SKIP) || tr.getMeta("history$") || tr.getMeta("preventUpdate") || tr.getMeta("y-sync$")) return;
    const before = ti === 0 ? oldState.selection : null;
    tr.steps.forEach((step, si) => {
      if (!(step instanceof ReplaceStep)) return;
      const doc = tr.docs[si]!;
      const { from, to } = step as unknown as { from: number; to: number };
      const slice = (step as unknown as { slice: Slice }).slice;
      const maps = rest(ti, si);
      if (to > from) {
        const removed = doc.slice(from, to);
        const keep = withoutInsertions(removed.content, ins);
        // Finales de párrafo afectados: los que eran inserciones propias se borran de verdad.
        const ends = blockEnds(doc, from, to);
        const realEnds = ends.filter((e) => !(isBreak(e.node.attrs.tcBreak) && e.node.attrs.tcBreak.kind === "ins"));
        if (hasText(keep) || realEnds.length) {
          const backward = !!before && before.empty && before.head === to;
          ops.push({ kind: "del", at: through(maps, from, -1), slice: new Slice(keep, removed.openStart, removed.openEnd), backward });
        } else if (ends.length) ops.push({ kind: "clear", at: through(maps, from, -1) });
      }
      if (slice.size > 0) ops.push({ kind: "ins", from: through(maps, from, 1), to: through(maps, from + slice.size, -1) });
    });
  });
  return ops;
}

export const TrackChanges = Extension.create<TrackOptions, Storage>({
  name: "folioTrack",
  addOptions() { return { author: () => "Yo" }; },
  addStorage() { return { enabled: false }; },
  addExtensions() { return [Insertion, Deletion, CommentRef]; },
  addGlobalAttributes() {
    return [{
      types: BLOCKS,
      attributes: {
        tcBreak: {
          default: null,
          keepOnSplit: false,
          parseHTML: (el: HTMLElement) => {
            const kind = el.getAttribute("data-tc-break");
            return kind === "ins" || kind === "del" ? { kind, id: el.getAttribute("data-tc-id") ?? "", author: el.getAttribute("data-tc-author") ?? "", date: el.getAttribute("data-tc-date") ?? "" } : null;
          },
          renderHTML: (a: Record<string, unknown>) => {
            const b = a.tcBreak;
            return isBreak(b) ? { "data-tc-break": b.kind, "data-tc-id": b.id, "data-tc-author": b.author, "data-tc-date": b.date } : {};
          },
        },
      },
    }];
  },
  addCommands() {
    const resolve = (accept: boolean, id?: string) => ({ state, tr, dispatch }: { state: EditorState; tr: Transaction; dispatch?: (tr: Transaction) => void }) => {
      const ins = state.schema.marks.insertion!;
      const del = state.schema.marks.deletion!;
      const ranges: { from: number; to: number; kind: ChangeKind; mark: ReturnType<MarkType["create"]> }[] = [];
      state.doc.descendants((n, pos) => {
        if (!n.isText) return true;
        for (const m of n.marks) if ((m.type === ins || m.type === del) && (!id || m.attrs.id === id)) ranges.push({ from: pos, to: pos + n.nodeSize, kind: m.type === ins ? "insertion" : "deletion", mark: m });
        return false;
      });
      const breaks: { pos: number; node: PMNode; b: BreakChange }[] = [];
      state.doc.descendants((n, pos) => {
        if (n.isTextblock && isBreak(n.attrs.tcBreak) && (!id || n.attrs.tcBreak.id === id)) breaks.push({ pos, node: n, b: n.attrs.tcBreak });
        return !n.isTextblock;
      });
      if (!ranges.length && !breaks.length) return false;
      if (!dispatch) return true;
      // De atrás hacia delante para que las posiciones sigan valiendo.
      for (const r of ranges.sort((a, b) => b.from - a.from)) {
        const remove = (r.kind === "insertion") !== accept;
        if (remove) tr.delete(r.from, r.to);
        else tr.removeMark(r.from, r.to, r.mark.type);
      }
      // Marcas de párrafo: aceptar una eliminación o rechazar una inserción une los párrafos.
      for (const { pos, node, b } of breaks.sort((x, y) => y.pos - x.pos)) {
        const at = tr.mapping.map(pos);
        tr.setNodeAttribute(at, "tcBreak", null);
        const join = (b.kind === "del") === accept;
        const end = at + tr.doc.nodeAt(at)!.nodeSize;
        if (join && tr.doc.resolve(end).nodeAfter?.isTextblock) tr.join(end);
        void node;
      }
      tr.setMeta(SKIP, true);
      return true;
    };
    return {
      setTrackChanges: (on) => ({ tr, dispatch }) => {
        this.storage.enabled = on;
        if (dispatch) tr.setMeta(trackKey, on).setMeta("addToHistory", false);
        return true;
      },
      acceptChange: (id) => resolve(true, id),
      rejectChange: (id) => resolve(false, id),
    };
  },
  addProseMirrorPlugins() {
    const storage = this.storage;
    const options = this.options;
    return [new Plugin({
      key: trackKey,
      appendTransaction(trs, oldState, newState) {
        if (!storage.enabled) return null;
        const ins = newState.schema.marks.insertion!;
        const del = newState.schema.marks.deletion!;
        const ops = collectOps(trs, oldState, ins);
        if (!ops.length) return null;
        const author = options.author();
        const date = new Date().toISOString();
        const tr = newState.tr;
        let cursor: number | null = null;
        const breaks: [number, number, string][] = [];
        for (const op of ops) {
          if (op.kind === "ins") {
            const from = tr.mapping.map(op.from, 1);
            const to = tr.mapping.map(op.to, -1);
            if (to <= from) continue;
            if (!hasText(tr.doc.slice(from, to).content)) { breaks.push([from, to, newId()]); continue; }
            // Mismo autor escribiendo seguido: el mismo cambio.
            const prev = tr.doc.resolve(from).nodeBefore;
            const near = prev && ins.isInSet(prev.marks);
            let same: { id: string; date: string } | null = near && near.attrs.author === author ? { id: String(near.attrs.id), date: String(near.attrs.date) } : null;
            // Escribir justo tras un Intro propio: el párrafo nuevo y su texto son el mismo cambio.
            if (!same && tr.doc.resolve(from).parentOffset === 0) {
              let last: BreakChange | null = null;
              tr.doc.nodesBetween(Math.max(0, from - 8), from, (n, pos) => {
                if (n.isTextblock && pos + n.nodeSize <= from) last = isBreak(n.attrs.tcBreak) ? n.attrs.tcBreak : null;
                return !n.isTextblock;
              });
              const lb = last as BreakChange | null;
              if (lb && lb.kind === "ins" && lb.author === author) same = { id: lb.id, date: lb.date };
            }
            const insId = same ? same.id : newId();
            tr.removeMark(from, to, del).addMark(from, to, ins.create({ id: insId, author, date: same ? same.date : date }));
            breaks.push([from, to, insId]);
          } else if (op.kind === "clear") {
            // Se ha deshecho un Intro propio: el párrafo unido ya no tiene marca de párrafo nueva.
            const $at = tr.doc.resolve(Math.min(tr.mapping.map(op.at, -1), tr.doc.content.size));
            if ($at.parent.isTextblock && isBreak($at.parent.attrs.tcBreak) && $at.parent.attrs.tcBreak.kind === "ins") tr.setNodeAttribute($at.before(), "tcBreak", null);
          } else {
            const at = tr.mapping.map(op.at, -1);
            const before = tr.doc.content.size;
            tr.replace(at, at, op.slice);
            const end = at + (tr.doc.content.size - before);
            // El texto que ya estaba eliminado conserva su marca; el resto se marca ahora.
            // Borrado contiguo a otro del mismo autor (retroceso o suprimir repetidos): mismo cambio.
            const side = [tr.doc.resolve(at).nodeBefore, tr.doc.resolve(end).nodeAfter].map((n) => n && del.isInSet(n.marks)).find((m) => m && m.attrs.author === author);
            const mark = del.create({ id: side ? String(side.attrs.id) : newId(), author, date: side ? String(side.attrs.date) : date });
            tr.doc.nodesBetween(at, end, (n, pos) => {
              if (n.isText && !del.isInSet(n.marks)) tr.addMark(Math.max(pos, at), Math.min(pos + n.nodeSize, end), mark);
            });
            for (const e of blockEnds(tr.doc, at, end)) {
              if (!isBreak(e.node.attrs.tcBreak)) tr.setNodeAttribute(e.pos, "tcBreak", { kind: "del", id: mark.attrs.id, author, date: mark.attrs.date } satisfies BreakChange);
            }
            if (op.backward) cursor = at;
            else if (cursor === null && trs.length === 1 && oldState.selection.empty) cursor = end;
          }
        }
        // Intro (o pegar varios párrafos): el párrafo que se parte lleva la marca de párrafo nueva.
        // Si ya tenía un cambio de final de párrafo, ese pasa al párrafo siguiente.
        for (const [from, to, id] of breaks) {
          const a = tr.mapping.slice(tr.steps.length).map(from);
          for (const e of blockEnds(tr.doc, a, a + (to - from))) {
            const old = e.node.attrs.tcBreak;
            const next = tr.doc.resolve(e.pos + e.node.nodeSize).nodeAfter;
            if (isBreak(old) && next?.isTextblock && !isBreak(next.attrs.tcBreak)) tr.setNodeAttribute(e.pos + e.node.nodeSize, "tcBreak", old);
            tr.setNodeAttribute(e.pos, "tcBreak", { kind: "ins", id, author, date } satisfies BreakChange);
          }
        }
        if (cursor !== null) tr.setSelection(TextSelection.create(tr.doc, Math.min(cursor, tr.doc.content.size)));
        return tr.setMeta(SKIP, true);
      },
    })];
  },
});

/** Lista de cambios del documento, agrupados por id y en orden. */
export function listChanges(doc: PMNode): TrackedChange[] {
  const map = new Map<string, TrackedChange>();
  doc.descendants((n, pos) => {
    if (n.isTextblock && isBreak(n.attrs.tcBreak)) {
      const b = n.attrs.tcBreak;
      const end = pos + n.nodeSize - 1;
      const c = map.get(b.id);
      if (c) { c.text = `${c.text} ¶`; c.from = Math.min(c.from, end); c.to = Math.max(c.to, end); }
      else map.set(b.id, { id: b.id, kind: b.kind === "ins" ? "insertion" : "deletion", author: b.author, date: b.date, text: b.kind === "ins" ? "¶ (párrafo nuevo)" : "¶ (unión de párrafos)", from: end, to: end });
    }
    if (!n.isText) return true;
    for (const m of n.marks) {
      if (m.type.name !== "insertion" && m.type.name !== "deletion") continue;
      const id = String(m.attrs.id || `${m.type.name}-${pos}`);
      const c = map.get(id);
      if (c) { c.text = c.text.replace(/ \(párrafo nuevo\)$/, " ") + n.text; c.to = pos + n.nodeSize; }
      else map.set(id, { id, kind: m.type.name as ChangeKind, author: String(m.attrs.author || ""), date: String(m.attrs.date || ""), text: n.text ?? "", from: pos, to: pos + n.nodeSize });
    }
    return false;
  });
  return [...map.values()].sort((a, b) => a.from - b.from);
}

/** HTML sin cambios pendientes: las inserciones se aceptan y las eliminaciones se quitan (vista «final»). */
export function finalHtml(html: string): string {
  if (typeof DOMParser === "undefined") return html;
  const body = new DOMParser().parseFromString(html, "text/html").body;
  body.querySelectorAll("del[data-tc]").forEach((d) => d.remove());
  body.querySelectorAll("ins[data-tc]").forEach((i) => i.replaceWith(...Array.from(i.childNodes)));
  // Uniones de párrafo pendientes: el texto del párrafo siguiente pasa a este.
  for (const p of Array.from(body.querySelectorAll("[data-tc-break]")).reverse()) {
    const next = p.nextElementSibling;
    if (p.getAttribute("data-tc-break") === "del" && next && /^(P|H[1-6])$/.test(next.tagName)) { p.append(...Array.from(next.childNodes)); next.remove(); }
    for (const a of ["data-tc-break", "data-tc-id", "data-tc-author", "data-tc-date"]) p.removeAttribute(a);
  }
  return body.innerHTML;
}

/**
 * Rango de un comentario en el HTML de exportación (span[data-cref]). No se aplica al editar:
 * solo se añade a una copia del documento para que el DOCX lleve los comentarios de Word.
 */
export const CommentRef = Mark.create({
  name: "commentRef",
  excludes: "",
  inclusive: false,
  addAttributes: () => ({ id: { default: "", parseHTML: (el: HTMLElement) => el.getAttribute("data-cref") ?? "", renderHTML: (a: Record<string, string>) => ({ "data-cref": a.id }) } }),
  parseHTML: () => [{ tag: "span[data-cref]" }],
  renderHTML: ({ HTMLAttributes }) => ["span", HTMLAttributes, 0],
});

/** HTML del documento con los rangos de los comentarios marcados (para exportar a Word). */
export function htmlWithComments(editor: Editor, comments: { id: string; from: number; to: number; orphan?: boolean }[]): string {
  const type = editor.schema.marks.commentRef;
  if (!type || !comments.length) return editor.getHTML();
  const tr = editor.state.tr;
  const size = tr.doc.content.size;
  for (const c of comments) if (!c.orphan && c.from < c.to && c.to <= size) tr.addMark(c.from, c.to, type.create({ id: c.id }));
  return getHTMLFromFragment(tr.doc.content, editor.schema);
}
