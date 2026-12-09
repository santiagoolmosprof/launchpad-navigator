import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { Fragment, Slice } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { readClip, stripClipMarker, writeClip } from "@/suite/clipboard";
import { htmlToScriptBlocks, scriptBlocksToHtml, scriptBlocksToText, SCRIPT_TYPES, type ScriptLike } from "@/suite/bridges/script-html";
import { layoutOf, paginateBlocks, paginateDocument, revisionChangedIds, sceneNumberMap } from "../lib/paginate";
import { patchDoc, updateDoc } from "../lib/store";
import type { BlockType, ScreenplayDocument, ScriptBlock } from "../lib/types";
import { cleanCharacterName, parseHeading, uid } from "../lib/utils";
import { Comments, mergeAnchors } from "@/suite/review/comments";
import { SpellCheck } from "@/suite/spell/extension";
import { blocksToContent, setFormatSource, paginationKey, readBlocks, scriptExtensions, Pagination, type PaginationOptions } from "./schema";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import { UndoRedo } from "@tiptap/extensions";
import { useGuionCollab } from "../lib/collab";

import { tt } from "@/suite/i18n";
const UPPER = new Set<BlockType>(["sceneHeading", "character", "transition", "shot"]);
const TIMES = ["DÍA", "NOCHE", "AMANECER", "ATARDECER", "CONTINUO", "MÁS TARDE", "MOMENTOS DESPUÉS"];
const TRANSITIONS = ["CORTE A:", "FUNDIDO A:", "FUNDIDO A NEGRO.", "ENCADENA CON:", "CORTE A NEGRO.", "FUNDIDO DE ENTRADA:"];

/**
 * Copiar y cortar: además del texto, se escriben el HTML con formato de guion (para Word, Google
 * Docs o Folio) y los elementos completos para pegarlos en otra app de la suite.
 */
function copyBlocks(view: EditorView, ev: ClipboardEvent, cut: boolean) {
  const { from, to, empty } = view.state.selection;
  if (empty || !ev.clipboardData) return false;
  const blocks: ScriptLike[] = [];
  view.state.doc.slice(from, to).content.forEach((n) => { blocks.push({ type: n.attrs.el as string, text: n.textContent }); });
  if (!blocks.length) return false;
  writeClip(ev.clipboardData, {
    text: scriptBlocksToText(blocks),
    html: scriptBlocksToHtml(blocks, { inlineStyles: true }),
    payload: { kind: "guion", type: "blocks", data: blocks },
  });
  ev.preventDefault();
  if (cut) view.dispatch(view.state.tr.deleteSelection().scrollIntoView());
  return true;
}

/** Pegar elementos de guion (copiados en Guion, o de un documento de Folio con formato de guion). */
function pasteBlocks(view: EditorView, ev: ClipboardEvent) {
  const clip = readClip(ev.clipboardData);
  const blocks = clip?.kind === "guion" && clip.type === "blocks" && Array.isArray(clip.data)
    ? (clip.data as ScriptLike[])
    : htmlToScriptBlocks(stripClipMarker(ev.clipboardData?.getData("text/html") ?? ""));
  if (!blocks?.length) return false;
  const { schema } = view.state;
  const nodes = blocks
    .filter((b) => b && typeof b.text === "string" && b.type !== "pageBreak")
    .map((b) => {
      const text = b.text.replace(/\n+/g, " ");
      return schema.nodes.scriptBlock.create({ id: uid("b"), el: SCRIPT_TYPES.has(b.type) ? b.type : "action" }, text ? schema.text(text) : undefined);
    });
  if (!nodes.length) return false;
  const { $from, empty } = view.state.selection;
  const frag = Fragment.fromArray(nodes);
  // Varios elementos pegados en una línea vacía o al final de una línea: entran como elementos
  // completos (sin mezclar el primero con la línea actual).
  if (nodes.length > 1 && empty && $from.depth === 1) {
    const blank = $from.parent.content.size === 0;
    if (blank || $from.parentOffset === $from.parent.content.size) {
      const at = blank ? $from.before() : $from.after();
      const tr = blank ? view.state.tr.replaceWith($from.before(), $from.after(), frag) : view.state.tr.insert(at, frag);
      const end = at + frag.size - 1;
      view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(end), -1)).scrollIntoView());
      return true;
    }
  }
  view.dispatch(view.state.tr.replaceSelection(new Slice(frag, 1, 1)).scrollIntoView());
  return true;
}

/** El editor sigue vivo (al ligarse a la sala se recrea y el anterior se destruye). */
const alive = (e: Editor | null): e is Editor => !!e && !e.isDestroyed && !(e as unknown as { destroyed?: boolean }).destroyed;

type Suggest = { items: string[]; index: number; from: number; to: number; x: number; y: number } | null;

/** Pasa los bloques de ProseMirror al modelo, conservando los datos extra (sinopsis, color…). */
function syncBlocks(editor: Editor, doc: ScreenplayDocument): ScriptBlock[] {
  const prev = new Map(doc.blocks.map((b) => [b.id, b]));
  const rev = doc.activeRevisionId;
  return readBlocks(editor.state.doc).map(({ id, type, text, dual }) => {
    const t = UPPER.has(type) ? text.toUpperCase() : text;
    const old = prev.get(id);
    if (old && old.type === type && old.text === t && !!old.dual === dual) return old;
    const { dual: _d, ...rest } = old ?? ({} as Partial<ScriptBlock>);
    void _d;
    return { ...rest, id, type, text: t, ...(dual ? { dual: true } : {}), changed: true, revision: rev };
  });
}

export function ScriptEditor({ doc, zoom, sceneNumbers, onEditor, onPages, onComment }: { doc: ScreenplayDocument; zoom: number; sceneNumbers: boolean; onEditor: (e: Editor | null) => void; onPages: (n: number) => void; onComment?: (id: string | null) => void }) {
  const onCommentRef = useRef(onComment);
  onCommentRef.current = onComment;
  const pushed = useRef<ScriptBlock[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const docRef = useRef(doc);
  docRef.current = doc;
  const [suggest, setSuggest] = useState<Suggest>(null);
  const suggestRef = useRef<Suggest>(null);
  suggestRef.current = suggest;

  const opts = useMemo<PaginationOptions>(() => ({
    paginate: (blocks) => (doc.pagesLocked ? paginateDocument({ ...doc, blocks }) : paginateBlocks(blocks, layoutOf(doc))),
    lines: layoutOf(doc).lines,
    revision: (() => {
      const r = doc.revisions.find((x) => x.id === doc.activeRevisionId);
      if (!r || r.id === doc.revisions[0]?.id) return null;
      return { name: r.name, date: new Date(r.date).toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", year: "2-digit" }) };
    })(),
    double: layoutOf(doc).double,
    sceneNumbers: sceneNumberMap(doc),
    changed: revisionChangedIds(doc),
    showSceneNumbers: sceneNumbers,
    showPages: true,
    format: doc.format,
  }), [doc, sceneNumbers]);
  setFormatSource(() => docRef.current.format);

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

  // Guion compartido: el texto viene de la sala (Yjs lleva su propio deshacer).
  const session = useGuionCollab((s) => (s.ready ? s.session : null));
  const rawEditor = useEditor({
    extensions: [...scriptExtensions().filter((x) => !(session && x.name === UndoRedo.name)).map((x) => (x === Pagination ? Pagination.configure({ options: opts }) : x)), ...(session ? [
      Collaboration.configure({ document: session.ydoc }),
      CollaborationCaret.configure({ provider: session.provider, user: session.awareness.getLocalState()?.user ?? { name: "Yo", color: "#2563eb" } }),
    ] : []), SpellCheck.configure({
      // Los personajes y localizaciones del guion no se marcan como errores.
      ignore: () => {
        const d = docRef.current;
        const set = new Set<string>();
        for (const name of [...Object.keys(d.characters), ...Object.keys(d.locations), ...d.blocks.filter((b) => b.type === "character").map((b) => cleanCharacterName(b.text))])
          for (const w of name.split(/[^\p{L}\p{M}'’-]+/u)) if (w) { set.add(w); set.add(w.toLowerCase()); set.add(w[0]!.toUpperCase() + w.slice(1).toLowerCase()); }
        return set;
      },
    }), Comments.configure({
      onAnchors: (anchors) => updateDoc((d) => { const c = d.comments && mergeAnchors(d.comments, anchors); return c && c !== d.comments ? { ...d, comments: c } : d; }),
      onActivate: (id) => onCommentRef.current?.(id),
    })],
    content: session ? undefined : blocksToContent(doc.blocks),
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "gs-editor", spellcheck: "false", lang: "es", "aria-label": "Texto del guion" },
      handleDOMEvents: {
        copy: (view, ev) => copyBlocks(view, ev, false),
        cut: (view, ev) => copyBlocks(view, ev, true),
      },
      handlePaste: (view, ev) => pasteBlocks(view, ev),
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
  }, [session]);
  // Al ligarse a la sala el editor se recrea: mientras tanto, el anterior ya no se usa.
  const editor = alive(rawEditor) ? rawEditor : null;
  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;
  // Con el editor ligado a la sala, él sincroniza el texto (y no el módulo de colaboración).
  useEffect(() => {
    if (!session || !editor) return;
    useGuionCollab.setState({ editorBound: true });
    return () => useGuionCollab.setState({ editorBound: false });
  }, [session, editor]);

  useEffect(() => { onEditor(editor); return () => onEditor(null); }, [editor, onEditor]);

  // Opciones de paginación nuevas (numeración bloqueada, revisión…): se redibujan las decoraciones.
  useEffect(() => {
    const storage = editor && !editor.isDestroyed ? (editor.storage as unknown as Record<string, { options: PaginationOptions } | undefined>).guionPagination : undefined;
    if (!editor || !storage) return;
    storage.options = opts;
    editor.view.dispatch(editor.state.tr.setMeta(paginationKey, true).setMeta("addToHistory", false));
    onPages(paginationKey.getState(editor.state)?.pages.length ?? 1);
  }, [editor, opts, onPages]);

  // Cambios hechos fuera del editor (tarjetas, renombrar, cambiar de guion): se carga el contenido.
  const lastId = useRef(doc.id);
  useEffect(() => {
    if (!editor || !alive(editor)) return;
    const switched = lastId.current !== doc.id;
    lastId.current = doc.id;
    if (!switched && doc.blocks === pushed.current) return;
    if (!switched) {
      // Si el texto coincide (solo cambiaron datos extra) no hace falta tocar el editor.
      const cur = readBlocks(editor.state.doc);
      if (cur.length === doc.blocks.length && cur.every((b, i) => b.id === doc.blocks[i].id && b.type === doc.blocks[i].type && b.dual === !!doc.blocks[i].dual && (UPPER.has(b.type) ? b.text.toUpperCase() : b.text) === doc.blocks[i].text)) { pushed.current = doc.blocks; return; }
    }
    clearTimeout(timer.current); timer.current = undefined;
    const sel = editor.state.selection.from;
    editor.commands.setContent(blocksToContent(doc.blocks), { emitUpdate: false });
    pushed.current = doc.blocks;
    if (!switched) { const p = Math.min(sel, editor.state.doc.content.size - 1); editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(editor.state.doc.resolve(Math.max(1, p))))); }
  }, [editor, doc.id, doc.blocks]);

  // Comentarios: las anclas se cargan al abrir el guion y cuando cambia la lista (añadir, resolver…).
  const comments = doc.comments;
  useEffect(() => { if (editor && alive(editor)) editor.commands.setComments(comments ?? []); }, [editor, doc.id, comments]);

  // Autocompletado: personajes, encabezados (INT./EXT., localizaciones, momento del día) y transiciones.
  useEffect(() => {
    if (!editor || !alive(editor)) return;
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
    if (!editor || !alive(editor)) return;
    let last = -1;
    const f = () => { const n = paginationKey.getState(editor.state)?.pages.length ?? 1; if (n !== last) { last = n; onPages(n); } };
    f();
    editor.on("transaction", f);
    return () => { editor.off("transaction", f); };
  }, [editor, onPages]);

  useEffect(() => () => { const e = editorRef.current; if (e && timer.current) push(e); }, []);

  useEffect(() => {
    if (!editor || !alive(editor)) return;
    const f = () => { if (timer.current) push(editor); };
    window.addEventListener("pagehide", f);
    return () => window.removeEventListener("pagehide", f);
  });

  return (
    <div className={`gs-pages paper-${doc.paper ?? "letter"}`} style={{ zoom: zoom / 100 } as React.CSSProperties}>
      <TitleBlock doc={doc} />
      <div className={`gs-sheet format-${doc.format} paper-${doc.paper ?? "letter"}`} style={{ "--rev-color": revColor(doc) } as React.CSSProperties}><EditorContent editor={rawEditor} /></div>
      {suggest && editor && (
        <ul className="gs-suggest" style={{ left: suggest.x, top: suggest.y + 4 }} role="listbox">
          {suggest.items.map((it, i) => (
            <li key={it} role="option" aria-selected={i === suggest.index} className={i === suggest.index ? "is-on" : ""} onMouseDown={(ev) => { ev.preventDefault(); accept(editor, suggest, i); }}>{it.trim()}</li>
          ))}
          <li className="gs-suggest-hint">{tt("↑↓ elegir · Intro o Tab aceptar · Esc cerrar")}</li>
        </ul>
      )}
    </div>
  );
}

/** Color de las marcas de revisión: el de la revisión en curso (la blanca usa el color de la app). */
function revColor(doc: ScreenplayDocument) {
  const r = doc.revisions.find((x) => x.id === doc.activeRevisionId);
  return !r || r.id === doc.revisions[0]?.id ? "var(--brand)" : `color-mix(in oklab, ${r.color} 80%, black)`;
}

/** Título y autor editables sobre la primera página (forman la portada del PDF). */
function TitleBlock({ doc }: { doc: ScreenplayDocument }) {
  return (
    <div className="gs-cover">
      <span className="gs-cover-label">{tt("Portada")}</span>
      <input className="gs-title-input" aria-label={tt("Título del guion")} value={doc.title} placeholder={tt("TÍTULO")} onChange={(e) => patchDoc({ title: e.target.value })} />
      <input className="gs-author-input" aria-label={tt("Autor")} value={doc.author} placeholder={tt("Escrito por…")} onChange={(e) => patchDoc({ author: e.target.value })} />
    </div>
  );
}
