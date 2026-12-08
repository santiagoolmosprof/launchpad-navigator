import { Extension, getHTMLFromFragment, Mark, mergeAttributes, type Editor } from "@tiptap/core";
import { Fragment, Slice, type MarkType, type Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { ReplaceStep, type Mapping } from "@tiptap/pm/transform";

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
  renderHTML: ({ HTMLAttributes }) => ["ins", mergeAttributes(HTMLAttributes, { "data-tc": "", class: "folio-ins", title: `Insertado por ${HTMLAttributes["data-author"] ?? ""}` }), 0],
});

export const Deletion = Mark.create({
  name: "deletion",
  inclusive: false,
  excludes: "insertion",
  addAttributes: () => changeAttrs,
  parseHTML: () => [{ tag: "del[data-tc]" }],
  renderHTML: ({ HTMLAttributes }) => ["del", mergeAttributes(HTMLAttributes, { "data-tc": "", class: "folio-del", title: `Eliminado por ${HTMLAttributes["data-author"] ?? ""}` }), 0],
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

type Op = { kind: "ins"; from: number; to: number } | { kind: "del"; at: number; slice: Slice; backward: boolean };

function collectOps(trs: readonly Transaction[], oldState: EditorState, ins: MarkType): Op[] {
  const ops: Op[] = [];
  const rest = (ti: number, si: number): Mapping[] => {
    const maps: Mapping[] = [trs[ti]!.mapping.slice(si + 1)];
    for (let k = ti + 1; k < trs.length; k++) maps.push(trs[k]!.mapping);
    return maps;
  };
  const through = (maps: Mapping[], pos: number, assoc: number) => maps.reduce((p, m) => m.map(p, assoc), pos);
  trs.forEach((tr, ti) => {
    if (!tr.docChanged || tr.getMeta(SKIP) || tr.getMeta("history$") || tr.getMeta("preventUpdate")) return;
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
        if (hasText(keep)) {
          const backward = !!before && before.empty && before.head === to;
          ops.push({ kind: "del", at: through(maps, from, -1), slice: new Slice(keep, removed.openStart, removed.openEnd), backward });
        }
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
      if (!ranges.length) return false;
      if (!dispatch) return true;
      // De atrás hacia delante para que las posiciones sigan valiendo.
      for (const r of ranges.sort((a, b) => b.from - a.from)) {
        const remove = (r.kind === "insertion") !== accept;
        if (remove) tr.delete(r.from, r.to);
        else tr.removeMark(r.from, r.to, r.mark.type);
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
        for (const op of ops) {
          if (op.kind === "ins") {
            const from = tr.mapping.map(op.from, 1);
            const to = tr.mapping.map(op.to, -1);
            if (to <= from) continue;
            // Mismo autor escribiendo seguido: el mismo cambio.
            const prev = tr.doc.resolve(from).nodeBefore;
            const near = prev && ins.isInSet(prev.marks);
            const same = near && near.attrs.author === author ? near : null;
            tr.removeMark(from, to, del).addMark(from, to, ins.create({ id: same ? String(same.attrs.id) : newId(), author, date: same ? String(same.attrs.date) : date }));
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
            if (op.backward) cursor = at;
            else if (cursor === null && trs.length === 1 && oldState.selection.empty) cursor = end;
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
    if (!n.isText) return true;
    for (const m of n.marks) {
      if (m.type.name !== "insertion" && m.type.name !== "deletion") continue;
      const id = String(m.attrs.id || `${m.type.name}-${pos}`);
      const c = map.get(id);
      if (c) { c.text += n.text; c.to = pos + n.nodeSize; }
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
