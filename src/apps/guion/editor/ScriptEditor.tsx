import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { paginateBlocks, paginateDocument, revisionChangedIds, sceneNumberMap } from "../lib/paginate";
import { patchDoc, updateDoc } from "../lib/store";
import type { BlockType, ScreenplayDocument, ScriptBlock } from "../lib/types";
import { cleanCharacterName, parseHeading } from "../lib/utils";
import { blocksToContent, paginationKey, readBlocks, scriptExtensions, Pagination, type PaginationOptions } from "./schema";

const UPPER = new Set<BlockType>(["sceneHeading", "character", "transition", "shot"]);
const TIMES = ["DÍA", "NOCHE", "AMANECER", "ATARDECER", "CONTINUO", "MÁS TARDE", "MOMENTOS DESPUÉS"];
const TRANSITIONS = ["CORTE A:", "FUNDIDO A:", "FUNDIDO A NEGRO.", "ENCADENA CON:", "CORTE A NEGRO.", "FUNDIDO DE ENTRADA:"];

type Suggest = { items: string[]; index: number; from: number; to: number; x: number; y: number } | null;

/** Pasa los bloques de ProseMirror al modelo, conservando los datos extra (sinopsis, color…). */
function syncBlocks(editor: Editor, doc: ScreenplayDocument): ScriptBlock[] {
  const prev = new Map(doc.blocks.map((b) => [b.id, b]));
  const rev = doc.activeRevisionId;
  return readBlocks(editor.state.doc).map(({ id, type, text }) => {
    const t = UPPER.has(type) ? text.toUpperCase() : text;
    const old = prev.get(id);
    if (old && old.type === type && old.text === t) return old;
    return { ...(old ?? {}), id, type, text: t, changed: true, revision: rev };
  });
}

export function ScriptEditor({ doc, zoom, sceneNumbers, onEditor, onPages }: { doc: ScreenplayDocument; zoom: number; sceneNumbers: boolean; onEditor: (e: Editor | null) => void; onPages: (n: number) => void }) {
  const pushed = useRef<ScriptBlock[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const docRef = useRef(doc);
  docRef.current = doc;
  const [suggest, setSuggest] = useState<Suggest>(null);
  const suggestRef = useRef<Suggest>(null);
  suggestRef.current = suggest;

  const opts = useMemo<PaginationOptions>(() => ({
    paginate: (blocks) => (doc.pagesLocked ? paginateDocument({ ...doc, blocks }) : paginateBlocks(blocks)),
    sceneNumbers: sceneNumberMap(doc),
    changed: revisionChangedIds(doc),
    showSceneNumbers: sceneNumbers,
    showPages: true,
  }), [doc, sceneNumbers]);

  const push = (e: Editor) => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const blocks = syncBlocks(e, docRef.current);
    pushed.current = blocks;
    updateDoc((d) => ({ ...d, blocks }));
  };

  const accept = (e: Editor, s: NonNullable<Suggest>, i = s.index) => {
    const text = s.items[i];
    if (!text) return;
    e.view.dispatch(e.state.tr.insertText(text, s.from, s.to).scrollIntoView());
    setSuggest(null);
  };

  const editor = useEditor({
    extensions: scriptExtensions().map((x) => (x === Pagination ? Pagination.configure({ options: opts }) : x)),
    content: blocksToContent(doc.blocks),
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "gs-editor", spellcheck: "true", lang: "es", "aria-label": "Texto del guion" },
      handleKeyDown: (view, ev) => {
        const s = suggestRef.current;
        if (!s) return false;
        const e = editorRef.current;
        if (ev.key === "ArrowDown") { setSuggest({ ...s, index: (s.index + 1) % s.items.length }); return true; }
        if (ev.key === "ArrowUp") { setSuggest({ ...s, index: (s.index - 1 + s.items.length) % s.items.length }); return true; }
        if ((ev.key === "Enter" || ev.key === "Tab") && e) { accept(e, s); return true; }
        if (ev.key === "Escape") { setSuggest(null); return true; }
        void view;
        return false;
      },
    },
    onUpdate: ({ editor: e }) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => push(e), 150);
    },
    onBlur: ({ editor: e }) => { if (timer.current) push(e); setTimeout(() => setSuggest(null), 120); },
  });
  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;

  useEffect(() => { onEditor(editor); return () => onEditor(null); }, [editor, onEditor]);

  // Opciones de paginación nuevas (numeración bloqueada, revisión…): se redibujan las decoraciones.
  useEffect(() => {
    if (!editor) return;
    (editor.storage as unknown as Record<string, { options: PaginationOptions }>).guionPagination.options = opts;
    editor.view.dispatch(editor.state.tr.setMeta(paginationKey, true).setMeta("addToHistory", false));
    onPages(paginationKey.getState(editor.state)?.pages.length ?? 1);
  }, [editor, opts, onPages]);

  // Cambios hechos fuera del editor (tarjetas, renombrar, cambiar de guion): se carga el contenido.
  const lastId = useRef(doc.id);
  useEffect(() => {
    if (!editor) return;
    const switched = lastId.current !== doc.id;
    lastId.current = doc.id;
    if (!switched && doc.blocks === pushed.current) return;
    if (!switched) {
      // Si el texto coincide (solo cambiaron datos extra) no hace falta tocar el editor.
      const cur = readBlocks(editor.state.doc);
      if (cur.length === doc.blocks.length && cur.every((b, i) => b.id === doc.blocks[i].id && b.type === doc.blocks[i].type && (UPPER.has(b.type) ? b.text.toUpperCase() : b.text) === doc.blocks[i].text)) { pushed.current = doc.blocks; return; }
    }
    clearTimeout(timer.current); timer.current = undefined;
    const sel = editor.state.selection.from;
    editor.commands.setContent(blocksToContent(doc.blocks), { emitUpdate: false });
    pushed.current = doc.blocks;
    if (!switched) { const p = Math.min(sel, editor.state.doc.content.size - 1); editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(editor.state.doc.resolve(Math.max(1, p))))); }
  }, [editor, doc.id, doc.blocks]);

  // Autocompletado: personajes, encabezados (INT./EXT., localizaciones, momento del día) y transiciones.
  useEffect(() => {
    if (!editor) return;
    const update = () => {
      const { state } = editor;
      const { $from, empty } = state.selection;
      if (!empty || !editor.isFocused || $from.depth === 0) return setSuggest(null);
      const node = $from.parent;
      const el = node.attrs.el as BlockType;
      const text = node.textContent;
      const atEnd = $from.parentOffset === text.length;
      const start = $from.start();
      const d = docRef.current;
      let items: string[] = [];
      let from = start;
      const up = text.toUpperCase();
      if (!atEnd) return setSuggest(null);
      if (el === "character") {
        const names = new Set(d.blocks.filter((b) => b.type === "character" && b.id !== node.attrs.id).map((b) => cleanCharacterName(b.text)).filter(Boolean));
        Object.keys(d.characters).forEach((n) => names.add(n));
        items = [...names].filter((n) => n.startsWith(up) && n !== up).sort().slice(0, 8);
        if (up && /\s\($/.test(up)) { items = ["(V.O.)", "(O.S.)", "(CONT'D)"]; from = start + text.length - 1; }
      } else if (el === "sceneHeading") {
        const dash = up.lastIndexOf(" - ");
        if (!/^(INT|EXT|I\/E)/.test(up)) items = ["INT. ", "EXT. ", "INT./EXT. "].filter((p) => p.startsWith(up) && p !== up);
        else if (dash >= 0) { const q = up.slice(dash + 3); items = TIMES.filter((t) => t.startsWith(q) && t !== q); from = start + dash + 3; }
        else {
          const m = /^(INT\.\/EXT\.|EXT\.\/INT\.|INT\.|EXT\.|I\/E\.?)\s*/.exec(up);
          if (m) {
            const q = up.slice(m[0].length);
            const locs = new Set(d.blocks.filter((b) => b.type === "sceneHeading" && b.id !== node.attrs.id).map((b) => parseHeading(b.text).location));
            Object.keys(d.locations).forEach((l) => locs.add(l));
            locs.delete("SIN LOCALIZACIÓN");
            items = [...locs].filter((l) => l.startsWith(q) && l !== q).sort().slice(0, 8).map((l) => `${l} - `);
            from = start + m[0].length;
          }
        }
      } else if (el === "transition") items = TRANSITIONS.filter((t) => t.startsWith(up) && t !== up);
      if (!items.length) return setSuggest(null);
      const c = editor.view.coordsAtPos($from.pos);
      setSuggest((s) => ({ items, index: s && s.items.join() === items.join() ? s.index : 0, from, to: $from.pos, x: c.left, y: c.bottom }));
    };
    editor.on("selectionUpdate", update);
    editor.on("update", update);
    return () => { editor.off("selectionUpdate", update); editor.off("update", update); };
  }, [editor]);

  // Número de páginas para la barra de estado.
  useEffect(() => {
    if (!editor) return;
    let last = -1;
    const f = () => { const n = paginationKey.getState(editor.state)?.pages.length ?? 1; if (n !== last) { last = n; onPages(n); } };
    f();
    editor.on("transaction", f);
    return () => { editor.off("transaction", f); };
  }, [editor, onPages]);

  useEffect(() => () => { const e = editorRef.current; if (e && timer.current) push(e); }, []);

  useEffect(() => {
    if (!editor) return;
    const f = () => { if (timer.current) push(editor); };
    window.addEventListener("pagehide", f);
    return () => window.removeEventListener("pagehide", f);
  });

  return (
    <div className="gs-pages" style={{ zoom: zoom / 100 } as React.CSSProperties}>
      <TitleBlock doc={doc} />
      <div className={`gs-sheet format-${doc.format}`}><EditorContent editor={editor} /></div>
      {suggest && editor && (
        <ul className="gs-suggest" style={{ left: suggest.x, top: suggest.y + 4 }} role="listbox">
          {suggest.items.map((it, i) => (
            <li key={it} role="option" aria-selected={i === suggest.index} className={i === suggest.index ? "is-on" : ""} onMouseDown={(ev) => { ev.preventDefault(); accept(editor, suggest, i); }}>{it.trim()}</li>
          ))}
          <li className="gs-suggest-hint">↑↓ elegir · Intro o Tab aceptar · Esc cerrar</li>
        </ul>
      )}
    </div>
  );
}

/** Título y autor editables sobre la primera página (forman la portada del PDF). */
function TitleBlock({ doc }: { doc: ScreenplayDocument }) {
  return (
    <div className="gs-cover">
      <span className="gs-cover-label">Portada</span>
      <input className="gs-title-input" aria-label="Título del guion" value={doc.title} placeholder="TÍTULO" onChange={(e) => patchDoc({ title: e.target.value })} />
      <input className="gs-author-input" aria-label="Autor" value={doc.author} placeholder="Escrito por…" onChange={(e) => patchDoc({ author: e.target.value })} />
    </div>
  );
}
