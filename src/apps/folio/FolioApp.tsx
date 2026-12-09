import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { Download, FileText, Focus, ListTree, Printer, X } from "lucide-react";
import { toast, Toaster } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ActionButton, AppFrame, AppHeader, SidePanel, StatusBar, ZoomControl, type SaveState } from "@/suite/shell/AppShell";
import { Library } from "@/suite/shell/Library";
import { mod, type MenuDef } from "@/suite/shell/menu";
import { themeMenu, languageMenu, useTheme } from "@/suite/theme";
import { Comments, mergeAnchors, suiteAuthor, type DocComment } from "@/suite/review/comments";
import { finalHtml, htmlWithComments, TrackChanges } from "./lib/track-changes";
import { ChangesPanel } from "./components/ChangesPanel";
import { SpellCheck } from "@/suite/spell/extension";
import { DictionaryDialog, SpellMenu, useSpellMenuItems } from "@/suite/spell/SpellMenu";
import { autoVersion, commentFromSelection, CommentsPanel, VersionsPanel } from "@/suite/review/ReviewPanels";
import { FolioToolbar } from "./components/FolioToolbar";
import { extractHeadings } from "./components/OutlineSidebar";
import { FindReplace } from "@/suite/shell/FindReplace";
import { createFolioExtensions } from "./lib/editor-extensions";
import { configurePagination, FIELDS, pageCount } from "./lib/pagination";
import { currentStyle, resolveStyle, STYLE_FONTS, STYLE_LIST, styleFromSelection, stylesCss, type DocStyles, type StyleDef, type StyleId } from "./lib/styles";
import { readClip } from "@/suite/clipboard";
import { scriptBlocksToHtml, type ScriptLike } from "@/suite/bridges/script-html";
import { downloadAtelier, isAtelierName, readAtelierFile } from "@/suite/storage/atelier";
import { clearMenuParam, menuRequested, putInbox, takeDocParam, takeInbox } from "@/suite/storage/registry";
import { flattenEmbeds } from "@/suite/embeds";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import { forgetRoom, newRoomId, takeRoomParam } from "@/suite/collab/session";
import { htmlToNode, writeFragment } from "@/suite/collab/seed";
import { getSchema } from "@tiptap/core";
import { useCollabSession } from "@/suite/collab/useCollab";
import { bindFields, type FieldBinding } from "@/suite/collab/fields";
import { CollabBadge, CollabDialog } from "@/suite/collab/CollabDialog";
import { EmbedDialog } from "./components/EmbedDialog";
import { EquationDialog, MergeBar, MergeDialog, SourcesDialog, TemplatesDialog, type CiteRequest } from "./components/AcademicDialogs";
import type { MathEdit } from "./lib/math";
import { REFRESH_CITATIONS } from "./lib/citation-nodes";
import { STYLE_NAMES, type CiteStyle } from "./lib/citations";
import { MERGE_PREVIEW, mergeAll, usedFields } from "./lib/merge";
import "./folio.css";
import {
  createDocumentFromTemplate, DEFAULT_PAGE_SETTINGS, DOCUMENT_TEMPLATES, generateDocId, loadUserTemplates, saveUserTemplates, templateFromDocument, type DocumentTemplate, MARGIN_PX, PAGE_DIMENSIONS_PX, getSheetDimensions, loadFolioDocuments, saveFolioDocuments, stripHtmlToText,
  type FolioDocument, type FolioVersion, type MarginPreset, type PageSettings, type PageSize,
} from "./lib/documents";

import { tt } from "@/suite/i18n";
import { isCompact, useCompact } from "@/suite/useCompact";
/** Texto de un documento línea a línea (un párrafo, título o celda por línea) para comparar versiones. */
function htmlLines(html: string): string {
  if (typeof DOMParser === "undefined") return stripHtmlToText(html);
  const body = new DOMParser().parseFromString(html, "text/html").body;
  const out: string[] = [];
  body.querySelectorAll("p, h1, h2, h3, h4, h5, h6, li, td, th, blockquote, pre").forEach((el) => {
    if (el.querySelector("p, li, td, th, h1, h2, h3, pre")) return;
    const t = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    out.push(el.tagName.match(/^H\d$/) ? `# ${t}` : el.tagName === "LI" ? `• ${t}` : t);
  });
  return out.join("\n");
}
type ReviewTab = "comments" | "changes" | "versions";

/** HTML listo para exportar: incrustaciones, ecuaciones (imagen, o LaTeX en Markdown y texto) y bibliografía. */
async function flattenForExport(html: string, type: string): Promise<string> {
  const { flattenBibliography } = await import("./lib/citation-nodes");
  let out = flattenBibliography(await flattenEmbeds(html, type !== "md"));
  if (out.includes("data-math")) {
    // Markdown escribe el LaTeX tal cual (htmlToMarkdown); el texto plano lo lleva entre dólares.
    if (type === "md") { /* nada que hacer */ }
    else if (type === "txt") {
      const root = new DOMParser().parseFromString(`<body>${out}</body>`, "text/html").body;
      root.querySelectorAll("[data-math]").forEach((el) => {
        const tex = el.getAttribute("data-latex") ?? el.textContent ?? "";
        if (el.getAttribute("data-math") === "block") { const p = root.ownerDocument.createElement("p"); p.textContent = `$$${tex}$$`; el.replaceWith(p); }
        else el.replaceWith(`$${tex}$`);
      });
      out = root.innerHTML;
    }
    else { const { flattenMath } = await import("./lib/math"); out = await flattenMath(out); }
  }
  return out;
}

/**
 * Folio: procesador de textos de la suite. El estado del texto vive en TipTap y solo se
 * sustituye al cambiar de documento. Guarda en el almacén común de la suite (IndexedDB), solo
 * los documentos que cambian, con volcado al ocultar la página. Importar/exportar DOCX carga sus librerías solo cuando se usan.
 */
/** Categoría de cada plantilla de serie, en la etiqueta de su tarjeta. */
/** Texto de las tarjetas de plantilla: etiqueta, tipo de documento y contenido. */
const FOLIO_CARDS: Record<string, { tag: string; kind: string; description: string }> = {
  propuesta: { tag: tt("Propuesta"), kind: tt("Estructura ejecutiva"), description: tt("Objetivos, alcance y presupuesto.") },
  carta: { tag: tt("Carta"), kind: tt("Correspondencia formal"), description: tt("Membrete, fecha y firma.") },
  acta: { tag: tt("Acta"), kind: tt("Registro de reuniones"), description: tt("Asistentes, acuerdos y tareas.") },
  academico: { tag: tt("Académico"), kind: tt("Documentación académica"), description: tt("Citas, ecuaciones y bibliografía.") },
  combinar: { tag: tt("Combinar"), kind: tt("Correspondencia múltiple"), description: tt("Una carta por destinatario.") },
};

export default function FolioApp() {
  const [docs, setDocs] = useState<FolioDocument[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<"editor" | "library">(() => (menuRequested() ? "library" : "editor"));
  useEffect(clearMenuParam, []);
  const [status, setStatus] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [outline, setOutline] = useState(() => !isCompact());
  const compact = useCompact();
  const [focus, setFocus] = useState(false);
  const [find, setFind] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [linkOpen, setLinkOpen] = useState(false);
  const [embedOpen, setEmbedOpen] = useState(false);
  const [paged, setPaged] = useState(() => localStorage.getItem("folio:paged") !== "0");
  const [chromeOpen, setChromeOpen] = useState(false);
  const [stylesOpen, setStylesOpen] = useState(false);
  const [note, setNote] = useState<{ pos: number | null; text: string } | null>(null);
  const [review, setReview] = useState<ReviewTab | null>(null);
  const [activeComment, setActiveComment] = useState<string | null>(null);
  const [finalView, setFinalView] = useState(false);
  const [dictOpen, setDictOpen] = useState(false);
  const [eqEdit, setEqEdit] = useState<MathEdit | null>(null);
  const [sourcesDlg, setSourcesDlg] = useState<{ cite: CiteRequest } | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeIndex, setMergeIndex] = useState<number | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [userTemplates, setUserTemplates] = useState<DocumentTemplate[]>([]);
  const citeCtx = useRef<{ sources: NonNullable<FolioDocument["sources"]>; style: CiteStyle }>({ sources: [], style: "apa" });
  const [, setRevision] = useState(0);
  const live = useRef({ docs, activeId });
  const savedRef = useRef(new Map<string, FolioDocument>());
  const booted = useRef(false);
  const editorRef = useRef<Editor | null>(null);
  const navigate = useNavigate();
  const activeRef = useRef(activeId);
  const storageReadable = useRef(false);
  const importRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const active = docs.find((d) => d.id === activeId);
  // Documento compartido: el texto vive en el Y.Doc de la sala y el editor se crea ligado a él.
  const openRoom = useCollabSession(active?.collab?.room, active?.collab?.server ?? "");
  const [collabOpen, setCollabOpen] = useState(false);
  // El editor se liga a la sala solo cuando ya está sincronizada y, si estaba vacía, con el texto
  // de quien la comparte: así nunca arranca vacío ni borra la copia local.
  const [session, setSession] = useState<typeof openRoom>(null);
  useEffect(() => {
    setSession(null);
    if (!openRoom) return;
    let off = false;
    void openRoom.ready.then(() => {
      if (off) return;
      const d = live.current.docs.find((x) => x.id === activeRef.current);
      if (d?.collab?.host && openRoom.ydoc.getXmlFragment("default").length === 0) {
        writeFragment(openRoom.ydoc, htmlToNode(getSchema([...createFolioExtensions(), TrackChanges]), d.content));
      }
      setSession(openRoom);
    });
    return () => { off = true; };
  }, [openRoom]);

  const editor = useEditor({
    extensions: [...createFolioExtensions({ collab: !!session, hooks: {
      onMathEdit: (e) => setEqEdit(e),
      onCitationEdit: (e) => setSourcesDlg({ cite: e }),
      citationContext: () => citeCtx.current,
    } }), ...(session ? [
      Collaboration.configure({ document: session.ydoc }),
      CollaborationCaret.configure({ provider: session.provider, user: session.awareness.getLocalState()?.user ?? { name: suiteAuthor(), color: "#2563eb" } }),
    ] : []), TrackChanges.configure({ author: suiteAuthor }), SpellCheck, Comments.configure({
      // Las anclas se mueven al escribir: se guardan con el documento activo.
      onAnchors: (anchors) => { const id = activeRef.current; setDocs((p) => p.map((d) => (d.id === id && d.comments ? { ...d, comments: mergeAnchors(d.comments, anchors) } : d))); },
      onActivate: (id) => { setActiveComment(id); if (id) setReview("comments"); },
    })],
    immediatelyRender: false,
    content: "<p></p>",
    editorProps: {
      attributes: { class: "folio-editor", spellcheck: "false", lang: "es", "aria-label": "Contenido del documento" },
      // Escenas copiadas en Guion: se pegan como elementos de guion con su formato.
      handlePaste: (_view, event) => {
        const clip = readClip(event.clipboardData);
        if (clip?.kind !== "guion" || clip.type !== "blocks" || !Array.isArray(clip.data)) return false;
        editorRef.current?.chain().focus().insertContent(scriptBlocksToHtml(clip.data as ScriptLike[])).run();
        return true;
      },
    },
    onUpdate: ({ editor: e }) => {
      const id = activeRef.current;
      setDocs((p) => p.map((d) => (d.id === id ? { ...d, content: e.getHTML(), updatedAt: new Date().toISOString() } : d)));
      setRevision((r) => r + 1);
    },
    onSelectionUpdate: () => setRevision((r) => r + 1),
  }, [session]);
  // Doble clic en una nota al pie: editar su texto.
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const dbl = (ev: MouseEvent) => {
      const el = (ev.target as HTMLElement).closest?.("sup.folio-fn");
      if (!el) return;
      const pos = editor.view.posAtDOM(el, 0);
      const node = editor.state.doc.nodeAt(pos);
      if (node?.type.name === "footnote") { ev.preventDefault(); setNote({ pos, text: String(node.attrs.text ?? "") }); }
    };
    const pages = () => setRevision((r) => r + 1);
    dom.addEventListener("dblclick", dbl);
    dom.addEventListener("folio-pages", pages);
    return () => { dom.removeEventListener("dblclick", dbl); dom.removeEventListener("folio-pages", pages); };
  }, [editor]);

  editorRef.current = editor;
  citeCtx.current = { sources: active?.sources ?? [], style: active?.citeStyle ?? "apa" };
  // Fuentes o estilo cambiados: citas y bibliografía se recalculan.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dispatch(editor.state.tr.setMeta(REFRESH_CITATIONS, true).setMeta("addToHistory", false));
  }, [editor, active?.sources, active?.citeStyle]);
  // Vista previa de la combinación: los campos muestran el registro elegido.
  const mergeRows = active?.merge?.rows ?? [];
  const previewRow = mergeIndex !== null ? mergeRows[Math.min(mergeIndex, mergeRows.length - 1)] ?? null : null;
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dispatch(editor.state.tr.setMeta(MERGE_PREVIEW, previewRow).setMeta("addToHistory", false));
  }, [editor, previewRow]);
  useEffect(() => { setMergeIndex(null); }, [activeId]);
  useEffect(() => { void loadUserTemplates().then(setUserTemplates); }, []);

  // Carga inicial: documentos del almacén común, `?doc=` del menú principal y la bandeja
  // (archivos que otra app de la suite envía a Folio).
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    void (async () => {
      try {
        const saved = await loadFolioDocuments();
        savedRef.current = new Map(saved.docs.map((d) => [d.id, d]));
        let list = saved.docs;
        let current = saved.activeId;
        const wanted = takeDocParam();
        if (wanted && list.some((d) => d.id === wanted)) current = wanted;
        // Enlace de invitación (?room=): se abre la copia de esa sala o se crea una nueva.
        const invite = takeRoomParam();
        if (invite) {
          const mine = list.find((d) => d.collab?.room === invite.room);
          if (mine) current = mine.id;
          else {
            const doc: FolioDocument = { ...createDocumentFromTemplate(), title: tt("Documento compartido"), content: "<p></p>", collab: { room: invite.room, ...(invite.server ? { server: invite.server } : {}), host: false } };
            list = [...list, doc]; current = doc.id;
            toast.success(tt("Te has unido al documento compartido"));
          }
        }
        const inbox = await takeInbox("folio");
        if (inbox) {
          const { folioFromAtelier } = await import("./lib/io");
          let doc = folioFromAtelier(inbox);
          if (list.some((d) => d.id === doc.id)) doc = { ...doc, id: generateDocId() };
          list = [...list, doc]; current = doc.id;
          toast.success(tt("Abierto «{0}»", doc.title));
        }
        storageReadable.current = true;
        setDocs(list); setActiveId(current); activeRef.current = current; setLoaded(true);
      } catch (error) {
        const message = error instanceof Error ? error.message : "No se pudo leer el almacenamiento";
        setStatus("error"); setSaveError(message); toast.error(message);
      }
    })();
  }, []);
  useEffect(() => {
    activeRef.current = activeId;
    if (editor && loaded) {
      const d = docs.find((x) => x.id === activeId);
      if (!session) editor.commands.setContent(d?.content ?? "<p></p>", { emitUpdate: false });
      editor.commands.setComments(d?.comments ?? []);
      editor.commands.setTrackChanges(!!d?.trackChanges);
      setActiveComment(null);
      setRevision((r) => r + 1);
      // Versión automática al abrir (si la última tiene más de media hora y el texto cambió).
      if (d) {
        const next = autoVersion<FolioVersion>(d.versions ?? [], () => ({ id: generateDocId(), name: "Al abrir", date: new Date().toISOString(), auto: true, title: d.title, content: d.content }), (v) => htmlLines(v.content), htmlLines(d.content));
        if (next) setDocs((p) => p.map((x) => (x.id === d.id ? { ...x, versions: next } : x)));
      }
    }
    // El contenido cambia a través de TipTap; solo un cambio de documento lo sustituye.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, editor, loaded]);

  // Colaboración: al sincronizar, quien comparte sube su texto si la sala está vacía, y los
  // datos del documento (título, comentarios, página, estilos, control de cambios) se comparten.
  const fields = useRef<FieldBinding<FolioDocument> | null>(null);
  useEffect(() => {
    if (!session || !editor) return;
    let off = false;
    void Promise.resolve().then(() => {
      if (off || editor.isDestroyed) return;
      const id = activeRef.current;
      const d = live.current.docs.find((x) => x.id === id);
      if (!d) return;
      const host = !!d.collab?.host;
      fields.current = bindFields<FolioDocument>(session.ydoc, ["title", "comments", "pageSettings", "styles", "trackChanges", "sources", "citeStyle", "merge"], d, host, (patch) => {
        setDocs((p) => p.map((x) => (x.id === id ? { ...x, ...patch } : x)));
        if (patch.comments) editor.commands.setComments(patch.comments);
        if ("trackChanges" in patch) editor.commands.setTrackChanges(!!patch.trackChanges);
      });
      // El texto que llega de la sala también se guarda en la copia local.
      setDocs((p) => p.map((x) => (x.id === id ? { ...x, content: editor.getHTML() } : x)));
    });
    return () => { off = true; fields.current?.destroy(); fields.current = null; };
  }, [session, editor]);
  useEffect(() => { if (active && fields.current) fields.current.push(active); }, [active]);
  const shareDoc = (server: string) => {
    if (!active) return;
    update(active.id, { collab: { room: newRoomId(), ...(server ? { server } : {}), host: true } });
    toast.success(tt("Documento compartido. Copia el enlace para invitar."));
  };
  const stopSharing = () => {
    if (!active?.collab) return;
    const room = active.collab.room;
    update(active.id, { collab: undefined, content: editor?.getHTML() ?? active.content });
    void forgetRoom(room);
    setCollabOpen(false);
    toast.info(tt("El documento ya no se comparte. Tu copia se queda como está."));
  };
  const persist = useCallback(async () => {
    if (!storageReadable.current) return;
    const r = await saveFolioDocuments(live.current.docs, live.current.activeId, savedRef.current);
    savedRef.current = r.saved;
    setStatus(r.ok ? "saved" : "error"); setSaveError(r.ok ? null : (r as { error: string }).error);
  }, []);
  useEffect(() => {
    live.current = { docs, activeId };
    if (!loaded) return;
    setStatus("saving");
    const t = window.setTimeout(() => void persist(), 450);
    return () => window.clearTimeout(t);
  }, [docs, activeId, loaded, persist]);
  useEffect(() => {
    const flush = () => void persist();
    const hidden = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush); document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", hidden); };
  }, [persist]);
  const saveNow = () => void persist();
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && k === "f") { e.preventDefault(); setFocus((f) => !f); return; }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (k === "h" || k === "f")) { e.preventDefault(); setFind(true); }
      if ((e.ctrlKey || e.metaKey) && k === "s") { e.preventDefault(); saveNow(); }
      if ((e.ctrlKey || e.metaKey) && k === "p") { e.preventDefault(); window.print(); }
      if ((e.ctrlKey || e.metaKey) && k === "k") { e.preventDefault(); setLinkOpen(true); }
      if ((e.ctrlKey || e.metaKey) && e.altKey && (k === "f" || e.code === "KeyF")) { e.preventDefault(); setNote({ pos: null, text: "" }); return; }
      if ((e.ctrlKey || e.metaKey) && e.altKey && e.code === "KeyM") { e.preventDefault(); newCommentRef.current(); return; }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.code === "KeyE") { e.preventDefault(); toggleTrackRef.current(); return; }
      if (e.key === "Escape") { setFind(false); setFocus(false); }
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);

  const update = (id: string, patch: Partial<FolioDocument>) => setDocs((p) => p.map((d) => (d.id === id ? { ...d, ...patch, updatedAt: new Date().toISOString() } : d)));
  const allTemplates = [...DOCUMENT_TEMPLATES, ...userTemplates];
  const create = (templateId?: string) => { const doc = createDocumentFromTemplate(allTemplates.find((t) => t.id === templateId)); setDocs((p) => [...p, doc]); setActiveId(doc.id); setView("editor"); };
  const duplicate = (id: string) => { const s = docs.find((d) => d.id === id); if (!s) return; const doc = { ...createDocumentFromTemplate(), title: tt("{0} — copia", s.title), content: s.content, pageSettings: { ...s.pageSettings }, ...(s.styles ? { styles: structuredClone(s.styles) } : {}) }; setDocs((p) => [...p, doc]); toast.success(tt("Documento duplicado")); };
  const remove = (id: string) => { const rest = docs.filter((d) => d.id !== id); setDocs(rest); if (activeId === id) setActiveId(rest[0]?.id ?? null); };
  const importFile = async (file: File) => {
    try {
      if (isAtelierName(file.name)) {
        const f = await readAtelierFile(file);
        if (f.kind === "vector") { await putInbox(f); navigate("/vector?inbox"); return; }
        const { folioFromAtelier } = await import("./lib/io");
        let doc = folioFromAtelier(f);
        if (docs.some((d) => d.id === doc.id)) doc = { ...doc, id: generateDocId() };
        setDocs((p) => [...p, doc]); setActiveId(doc.id); setView("editor");
        toast.success(f.kind === "guion" ? tt("Guion abierto como documento") : tt("Documento abierto"));
        return;
      }
      const { importDocumentFile } = await import("./lib/io");
      const r = await importDocumentFile(file);
      const doc = { ...createDocumentFromTemplate(), title: r.title, content: r.content };
      setDocs((p) => [...p, doc]); setActiveId(doc.id); setView("editor");
      toast.success(tt("Documento importado"));
      if (/\.docx$/i.test(file.name)) toast.info(tt("El formato complejo de Word puede variar al importarlo."));
    } catch (err) { toast.error(err instanceof Error ? err.message : tt("No se pudo importar el documento")); }
  };
  const exportFile = async (type: ExportType) => {
    if (!active) return;
    try {
      const io = await import("./lib/io");
      // El DOCX lleva los cambios como revisiones de Word y los comentarios; el resto, el texto final.
      const html = editor?.getHTML() ?? active.content;
      const content = type === "docx" && editor ? htmlWithComments(editor, active.comments ?? []) : type === "atelier" ? html : finalHtml(html);
      // Las incrustaciones viajan como su instantánea (los dibujos, en PNG salvo en Markdown/.atelier).
      const fresh = { ...active, content: type === "atelier" ? content : await flattenForExport(content, type) };
      if (type === "pdf") { const { exportDocumentToPdf } = await import("./lib/pdf"); await exportDocumentToPdf(fresh); return; }
      if (type === "odt") { const { exportOdt } = await import("./lib/formats"); io.triggerDownload(await exportOdt(fresh), io.safeFilename(fresh.title, "odt")); return; }
      if (type === "md") { const { htmlToMarkdown } = await import("./lib/formats"); io.triggerDownload(new Blob([htmlToMarkdown(fresh.content, fresh.title)], { type: "text/markdown;charset=utf-8" }), io.safeFilename(fresh.title, "md")); return; }
      if (type === "atelier") downloadAtelier(io.folioToAtelier(fresh));
      else if (type === "docx") { await io.exportDocumentToDocx(fresh); toast.info(tt("DOCX exportado. El formato complejo puede variar.")); } else io.exportDocumentToTxt(fresh);
    } catch { toast.error(tt("No se pudo exportar el documento")); }
  };
  /** Combinar: un documento nuevo, o un PDF, con una copia por registro. */
  const finishMerge = async (how: "doc" | "pdf") => {
    if (!active?.merge?.rows.length || !editor) return;
    const merged = mergeAll(finalHtml(editor.getHTML()), active.merge.rows);
    if (how === "doc") {
      const doc = { ...createDocumentFromTemplate(), title: tt("{0} (combinado)", active.title), content: merged, pageSettings: { ...active.pageSettings }, ...(active.styles ? { styles: structuredClone(active.styles) } : {}) };
      setDocs((p) => [...p, doc]); setActiveId(doc.id); setMergeOpen(false); setMergeIndex(null);
      toast.success(tt("Documento combinado: {0} copias", active.merge.rows.length));
      return;
    }
    try {
      const { exportDocumentToPdf } = await import("./lib/pdf");
      await exportDocumentToPdf({ ...active, title: tt("{0} (combinado)", active.title), content: await flattenForExport(merged, "pdf") });
    } catch { toast.error(tt("No se pudo crear el PDF")); }
  };
  const saveTemplate = (name: string, description: string) => {
    if (!active) return;
    const next = [...userTemplates, templateFromDocument({ ...active, content: editor?.getHTML() ?? active.content }, name, description)];
    setUserTemplates(next); void saveUserTemplates(next);
    toast.success(tt("Plantilla guardada. Está en Archivo › Nuevo desde plantilla."));
  };
  const deleteTemplate = (id: string) => { const next = userTemplates.filter((t) => t.id !== id); setUserTemplates(next); void saveUserTemplates(next); };
  const insertImage = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => { if (typeof reader.result === "string") editor?.chain().focus().setImage({ src: reader.result, alt: file.name }).run(); };
    reader.readAsDataURL(file);
  };

  const settings = active?.pageSettings ?? DEFAULT_PAGE_SETTINGS;
  const setPage = (p: Partial<PageSettings>) => activeId && update(activeId, { pageSettings: { ...settings, ...p } });
  useEffect(() => {
    const style = document.createElement("style");
    style.textContent = `@media print { @page { size: ${settings.size === "a4" ? "A4" : "letter"} ${settings.orientation}; margin: ${paged ? 0 : `${MARGIN_PX[settings.margins].dxa / 1440}in`}; } }`;
    document.head.appendChild(style);
    return () => style.remove();
  }, [settings.size, settings.orientation, settings.margins, paged]);

  const sheet = getSheetDimensions(settings);
  useEffect(() => { localStorage.setItem("folio:paged", paged ? "1" : "0"); }, [paged]);
  useEffect(() => {
    if (!editor) return;
    configurePagination(editor, {
      geometry: paged && active ? { width: sheet.width, height: sheet.minHeight, padX: sheet.padding, padY: sheet.padding } : null,
      chrome: { header: settings.header ?? "", footer: settings.footer ?? "", differentFirst: !!settings.differentFirst },
      title: active?.title ?? "",
      styleKey: JSON.stringify(active?.styles ?? null),
    });
  });
  // Revisión: comentarios y versiones (panel común de la suite).
  const comments = active?.comments ?? [];
  const setComments = (list: DocComment[]) => {
    if (!activeId) return;
    setDocs((p) => p.map((d) => (d.id === activeId ? { ...d, comments: list } : d)));
    editor?.commands.setComments(list);
  };
  const newComment = () => {
    const c = commentFromSelection(editor);
    if (!c) { toast.info(tt("Selecciona el texto que quieres comentar.")); return; }
    setComments([...comments, c]);
    setActiveComment(c.id);
    editor?.commands.setActiveComment(c.id);
    setReview("comments");
  };
  const tracking = !!active?.trackChanges;
  const toggleTrack = () => {
    if (!activeId || !editor) return;
    const on = !tracking;
    update(activeId, { trackChanges: on });
    editor.commands.setTrackChanges(on);
    toast(on ? tt("Control de cambios activado") : tt("Control de cambios desactivado"));
  };
  const toggleTrackRef = useRef(toggleTrack);
  toggleTrackRef.current = toggleTrack;
  const newCommentRef = useRef(newComment);
  newCommentRef.current = newComment;
  const pickComment = (id: string | null) => { setActiveComment(id); editor?.commands.setActiveComment(id); };
  const versions = active?.versions ?? [];
  const setVersions = (list: FolioVersion[]) => activeId && setDocs((p) => p.map((d) => (d.id === activeId ? { ...d, versions: list } : d)));
  const snapshot = (name: string, auto = false): FolioVersion => ({ id: generateDocId(), name, date: new Date().toISOString(), ...(auto ? { auto } : {}), title: active?.title ?? "", content: editor?.getHTML() ?? active?.content ?? "" });
  const restoreVersion = (vid: string) => {
    const v = versions.find((x) => x.id === vid);
    if (!v || !activeId || !editor) return;
    setVersions([...versions, snapshot("Antes de restaurar", true)]);
    // Restaurar no es una edición rastreable: se desactiva el control mientras se carga.
    editor.commands.setTrackChanges(false);
    editor.commands.setContent(v.content, { emitUpdate: true });
    editor.commands.setTrackChanges(!!active?.trackChanges);
    editor.commands.setComments(comments);
    toast.success(tt("Restaurada «{0}»", v.name));
  };
  const saveNote = (text: string) => {
    if (!editor || !note) return;
    const t = text.trim();
    if (note.pos == null) { if (t) editor.chain().focus().insertFootnote(t).run(); }
    else if (!t) editor.chain().focus().deleteRange({ from: note.pos, to: note.pos + 1 }).run();
    else editor.view.dispatch(editor.state.tr.setNodeAttribute(note.pos, "text", t));
    setNote(null);
  };
  const headings = extractHeadings(editor);
  const text = editor?.getText() ?? "";
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const pagesEstimate = paged ? pageCount(editor) : Math.max(1, Math.ceil(words / 450));
  const menus = useFolioMenus({ openDictionary: () => setDictOpen(true), tracking, toggleTrack, finalView, setFinalView, review, setReview, newComment, saveVersion: () => { setVersions([...versions, snapshot(`Versión ${versions.length + 1}`)]); setReview("versions"); toast.success(tt("Versión guardada")); }, editor, settings, setPage, outline, setOutline, focus, setFocus, setFind, zoom, setZoom, create, openLibrary: () => setView("library"), importDoc: () => importRef.current?.click(), exportFile, insertImage: () => imageRef.current?.click(), insertLink: () => setLinkOpen(true), insertEmbed: () => setEmbedOpen(true), openCollab: () => setCollabOpen(true), saveNow, hasDoc: !!active, openStyles: () => setStylesOpen(true), paged, setPaged, openChrome: () => setChromeOpen(true), newNote: () => setNote({ pos: null, text: "" }),
    userTemplates, openTemplates: () => setTemplatesOpen(true),
    openEquation: (display) => setEqEdit({ pos: -1, latex: "", display, numbered: false }),
    openSources: () => setSourcesDlg({ cite: null }), citeStyle: active?.citeStyle ?? "apa", setCiteStyle: (st) => active && update(active.id, { citeStyle: st }),
    openMerge: () => setMergeOpen(true), mergeFields: active?.merge?.fields ?? [], mergePreview: mergeIndex !== null, canMerge: !!active?.merge?.rows.length && usedFields(editor?.getHTML() ?? "").length > 0,
    toggleMergePreview: () => setMergeIndex((i) => (i === null ? 0 : null)), finishMerge: (how) => void finishMerge(how) });
  const items = useMemo(() => docs.map((d) => ({ id: d.id, title: d.title, updatedAt: d.updatedAt, preview: stripHtmlToText(d.content).slice(0, 300), meta: PAGE_DIMENSIONS_PX[d.pageSettings.size].label.split(" ")[0] })), [docs]);

  return (
    <AppFrame app="folio" title={view === "editor" ? active?.title : tt("Documentos")} className={focus ? "is-focus" : undefined}>
      <Toaster position="bottom-center" richColors closeButton />
      <input ref={importRef} type="file" accept=".docx,.odt,.md,.markdown,.txt,.html,.htm,.gremio,.atelier" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
      <input ref={imageRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) insertImage(f); e.target.value = ""; }} />
      {saveError && <div role="alert" className="folio-save-error no-print">{tt("Error al guardar:")} {saveError} {tt("· Exporta tu documento para conservar una copia.")}</div>}

      {!focus && view !== "library" && (
        <AppHeader
          app="folio"
          onAppClick={() => setView("library")}
          title={view === "editor" ? active?.title ?? "" : tt("Mis documentos")}
          onTitle={view === "editor" && activeId ? (title) => update(activeId, { title }) : undefined}
          titlePlaceholder={tt("Documento sin título")}
          save={view === "editor" ? status : undefined}
          saveTip={status === "error" ? saveError ?? undefined : tt("Se guarda automáticamente en este dispositivo")}
          menus={view === "editor" ? menus : undefined}
          actions={view === "editor" ? <>
            <CollabBadge session={openRoom} onClick={() => setCollabOpen(true)} />
            <ActionButton onClick={() => void exportFile("pdf")} title={tt("Descargar en PDF (Imprimir está en Archivo)")}><Printer /> PDF</ActionButton>
            <ActionButton primary onClick={() => void exportFile("docx")} title={tt("Exportar como Word (.docx)")}><Download /> {tt("DOCX")}</ActionButton>
          </> : <ActionButton onClick={() => setView("editor")} disabled={!active}>{tt("Volver al documento")}</ActionButton>}
        />
      )}

      {view === "library" ? (
        <Library
          back={active ? { label: tt("Volver al documento"), onClick: () => setView("editor") } : undefined}
          app="folio" heading={tt("Mis documentos")} newLabel={tt("Nuevo documento")} items={items}
          templates={allTemplates.map((t) => ({ id: t.id, name: t.name, description: FOLIO_CARDS[t.id]?.description ?? t.description, kind: FOLIO_CARDS[t.id]?.kind, tag: t.user ? tt("Mía") : FOLIO_CARDS[t.id]?.tag }))}
          accept=".docx,.odt,.md,.markdown,.txt,.html,.htm,.gremio,.atelier" onImport={(f) => void importFile(f)}
          onOpen={(id) => { setActiveId(id); setView("editor"); }} onCreate={create} onDuplicate={duplicate} onRename={(id, title) => update(id, { title })} onDelete={remove}
        />
      ) : <>
        {!focus && <FolioToolbar editor={editor} onStyles={() => setStylesOpen(true)} onFind={() => setFind((v) => !v)} onImage={() => imageRef.current?.click()} onLink={() => setLinkOpen(true)} />}
        {mergeIndex !== null && mergeRows.length > 0 && <MergeBar index={Math.min(mergeIndex, mergeRows.length - 1)} total={mergeRows.length} onGo={setMergeIndex} onClose={() => setMergeIndex(null)} />}
        <div className="st-body">
          {outline && !focus && (
            <SidePanel title={tt("Índice")} actions={<button type="button" className="st-tool" title={tt("Ocultar índice")} onClick={() => setOutline(false)}><ListTree /></button>}>
              {headings.length === 0
                ? <p className="st-muted px-4 py-3 text-xs leading-relaxed">{tt("Usa Título 1, 2 o 3 para crear el índice navegable del documento.")}</p>
                : <ul className="folio-outline">{headings.map((h, i) => (
                    <li key={`${h.pos}-${i}`}><button type="button" className={`lvl-${h.level}`} title={h.text} onClick={() => { editor?.chain().focus().setTextSelection(h.pos + 1).scrollIntoView().run(); if (compact) setOutline(false); }}>{h.text}</button></li>
                  ))}</ul>}
            </SidePanel>
          )}
          <main className="st-stage folio-print-canvas folio-canvas">
            {focus && <button type="button" className="st-action folio-exit-focus no-print" onClick={() => setFocus(false)}><Focus size={14} /> {tt("Salir de concentración")}</button>}
            {active ? (
              <div className={`folio-print-sheet folio-sheet page-${settings.size} orientation-${settings.orientation}${paged ? " is-paged" : ""}${finalView ? " tc-final" : ""}`} style={{ "--sheet-width": `${sheet.width}px`, "--sheet-height": `${sheet.minHeight}px`, "--sheet-padding": `${sheet.padding}px`, "--document-zoom": zoom / 100 } as React.CSSProperties}>
                <style>{stylesCss(".folio-sheet", active.styles)}</style>
                <EditorContent editor={editor} />
              </div>
            ) : (
              <div className="st-empty m-10 no-print"><FileText className="mx-auto mb-3" /><p>{tt("Abre o crea un documento.")}</p><div className="mt-4 flex justify-center gap-2"><button type="button" className="st-action is-primary" onClick={() => create()}>{tt("Nuevo documento")}</button><button type="button" className="st-action" onClick={() => setView("library")}>{tt("Mis documentos")}</button></div></div>
            )}
          </main>
          {review && !focus && active && (
            <SidePanel side="right" className="folio-review" title={
              <span className="st-review-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={review === "comments"} className={review === "comments" ? "is-on" : ""} onClick={() => setReview("comments")}>{tt("Comentarios")}{comments.filter((c) => !c.resolved).length ? ` · ${comments.filter((c) => !c.resolved).length}` : ""}</button>
                <button type="button" role="tab" aria-selected={review === "changes"} className={review === "changes" ? "is-on" : ""} onClick={() => setReview("changes")}>{tt("Cambios")}</button>
                <button type="button" role="tab" aria-selected={review === "versions"} className={review === "versions" ? "is-on" : ""} onClick={() => setReview("versions")}>{tt("Versiones")}</button>
              </span>
            } actions={<button type="button" className="st-tool" title={tt("Cerrar panel")} aria-label={tt("Cerrar panel")} onClick={() => setReview(null)}><X /></button>}>
              {review === "comments" ? <CommentsPanel editor={editor} comments={comments} onChange={setComments} active={activeComment} setActive={pickComment} onNew={newComment} />
                : review === "changes" ? <ChangesPanel editor={editor} enabled={tracking} onToggle={toggleTrack} final={finalView} setFinal={setFinalView} />
                : <VersionsPanel versions={versions} onSave={(name) => { setVersions([...versions, snapshot(name)]); toast.success(tt("Versión guardada")); }} onRestore={restoreVersion}
                    onDelete={(vid) => setVersions(versions.filter((v) => v.id !== vid))} onRename={(vid, name) => setVersions(versions.map((v) => (v.id === vid ? { ...v, name } : v)))}
                    textOf={(vid) => htmlLines(versions.find((v) => v.id === vid)?.content ?? "")} currentText={() => htmlLines(editor?.getHTML() ?? "")} />}
            </SidePanel>
          )}
        </div>
        {find && <FindReplace editor={editor} onClose={() => setFind(false)} />}
        {!focus && (
          <StatusBar right={<ZoomControl value={zoom} onChange={setZoom} max={180} />}>
            <strong>{words} {words === 1 ? tt("palabra") : tt("palabras")}</strong>
            {tracking && <button type="button" className="folio-track-pill" onClick={() => setReview("changes")} title={tt("Las ediciones quedan marcadas. Ctrl+Mayús+E para desactivar")}>{tt("● Control de cambios")}</button>}
            <span>{text.length} {tt("caracteres")}</span>
            <span>{paged ? "" : "≈ "}{pagesEstimate} {pagesEstimate === 1 ? tt("página") : tt("páginas")}</span>
            <span>{PAGE_DIMENSIONS_PX[settings.size].label.split(" ")[0]} · {settings.orientation === "portrait" ? tt("Vertical") : tt("Horizontal")} {tt("· Márgenes")} {MARGIN_PX[settings.margins].label.split(" ")[0].toLowerCase()}</span>
          </StatusBar>
        )}
      </>}
      <LinkDialog open={linkOpen} editor={editor} onClose={() => setLinkOpen(false)} />
      {collabOpen && active && <CollabDialog kind="folio" shared={active.collab} session={openRoom} onShare={shareDoc} onStop={stopSharing} onClose={() => setCollabOpen(false)} />}
      {embedOpen && editor && <EmbedDialog editor={editor} onClose={() => setEmbedOpen(false)} />}
      {eqEdit && editor && <EquationDialog editor={editor} edit={eqEdit} onClose={() => setEqEdit(null)} />}
      {sourcesDlg && editor && active && <SourcesDialog editor={editor} sources={active.sources ?? []} style={active.citeStyle ?? "apa"} cite={sourcesDlg.cite} onChange={(sources) => update(active.id, { sources })} onStyle={(citeStyle) => update(active.id, { citeStyle })} onClose={() => setSourcesDlg(null)} />}
      {mergeOpen && editor && active && <MergeDialog editor={editor} data={active.merge} html={editor.getHTML()} onData={(merge) => { update(active.id, { merge }); if (!merge) setMergeIndex(null); }} onPreview={setMergeIndex} onFinish={(how) => void finishMerge(how)} onClose={() => setMergeOpen(false)} />}
      {templatesOpen && <TemplatesDialog templates={userTemplates} docTitle={active ? active.title : null} onSave={saveTemplate} onDelete={deleteTemplate} onClose={() => setTemplatesOpen(false)} />}
      <HeaderFooterDialog open={chromeOpen} settings={settings} onClose={() => setChromeOpen(false)} onSave={(p) => { setPage(p); setPaged(true); }} />
      <StylesDialog open={stylesOpen} editor={editor} styles={active?.styles} onClose={() => setStylesOpen(false)} onSave={(st) => activeId && update(activeId, { styles: st })} />
      <SpellMenu editor={editor} />
      <DictionaryDialog open={dictOpen} onClose={() => setDictOpen(false)} />
      <FootnoteDialog note={note} onClose={() => setNote(null)} onSave={saveNote} />
    </AppFrame>
  );
}

function StylesDialog({ open, editor, styles, onClose, onSave }: { open: boolean; editor: Editor | null; styles?: DocStyles; onClose: () => void; onSave: (s: DocStyles | undefined) => void }) {
  const [draft, setDraft] = useState<DocStyles>({});
  const [sel, setSel] = useState<StyleId>("normal");
  useEffect(() => { if (open) { setDraft(structuredClone(styles ?? {})); setSel(currentStyle(editor)); } }, [open, styles, editor]);
  const d = resolveStyle(sel, draft);
  const set = (p: Partial<StyleDef>) => setDraft((x) => ({ ...x, [sel]: { ...(x[sel] ?? {}), ...p } }));
  const changed = (id: StyleId) => !!draft[id] && Object.keys(draft[id]!).length > 0;
  const fontOptions = STYLE_FONTS.some((f) => f.value === d.font) ? STYLE_FONTS : [...STYLE_FONTS, { label: d.font.split(",")[0]!.replace(/"/g, ""), value: d.font }];
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog folio-styles-dialog">
        <DialogTitle>{tt("Estilos del documento")}</DialogTitle>
        <div className="folio-styles">
          <ul className="folio-styles-list" role="listbox" aria-label={tt("Estilos")}>
            {STYLE_LIST.map((x) => (
              <li key={x.id}><button type="button" role="option" aria-selected={sel === x.id} className={sel === x.id ? "is-on" : ""} onClick={() => setSel(x.id)}>{x.name}{changed(x.id) && <i title={tt("Modificado")}> •</i>}</button></li>
            ))}
          </ul>
          <div className="folio-styles-form">
            <div className="folio-styles-preview" style={{ fontFamily: d.font, fontSize: `${Math.min(d.size, 28)}pt`, color: d.color, fontWeight: d.bold ? 700 : 400, fontStyle: d.italic ? "italic" : "normal", textTransform: d.upper ? "uppercase" : "none", textAlign: d.align || "left" }}>
              {STYLE_LIST.find((x) => x.id === sel)!.name}{tt(": el veloz murciélago hindú")}
            </div>
            <label>{tt("Tipografía")}
              <select className="st-select" value={d.font} onChange={(e) => set({ font: e.target.value })}>{fontOptions.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}</select>
            </label>
            <div className="folio-styles-row">
              <label>{tt("Tamaño (pt)")}<input className="st-input" type="number" min={5} max={96} step={0.5} value={d.size} onChange={(e) => set({ size: Math.min(96, Math.max(5, Number(e.target.value) || d.size)) })} /></label>
              <label>{tt("Color")}<input type="color" className="folio-styles-color" value={d.color.slice(0, 7)} onChange={(e) => set({ color: e.target.value })} /></label>
              <label>{tt("Alineación")}
                <select className="st-select" value={d.align} onChange={(e) => set({ align: e.target.value as StyleDef["align"] })}>
                  <option value="">{tt("Según el párrafo")}</option><option value="left">{tt("Izquierda")}</option><option value="center">{tt("Centro")}</option><option value="right">{tt("Derecha")}</option><option value="justify">{tt("Justificado")}</option>
                </select>
              </label>
            </div>
            <div className="folio-styles-row">
              <label>{tt("Espacio antes (pt)")}<input className="st-input" type="number" min={0} max={120} value={d.before} onChange={(e) => set({ before: Math.max(0, Number(e.target.value) || 0) })} /></label>
              <label>{tt("Espacio después (pt)")}<input className="st-input" type="number" min={0} max={120} value={d.after} onChange={(e) => set({ after: Math.max(0, Number(e.target.value) || 0) })} /></label>
            </div>
            <div className="folio-styles-checks">
              <label><input type="checkbox" checked={d.bold} onChange={(e) => set({ bold: e.target.checked })} /> {tt("Negrita")}</label>
              <label><input type="checkbox" checked={d.italic} onChange={(e) => set({ italic: e.target.checked })} /> {tt("Cursiva")}</label>
              <label><input type="checkbox" checked={d.upper} onChange={(e) => set({ upper: e.target.checked })} /> {tt("Mayúsculas")}</label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className="st-action" disabled={!editor} title={tt("Usa el formato del texto seleccionado")} onClick={() => editor && set(styleFromSelection(editor, d))}>{tt("Tomar de la selección")}</button>
              <button type="button" className="st-action" disabled={!changed(sel)} onClick={() => setDraft((x) => { const n = { ...x }; delete n[sel]; return n; })}>{tt("Restablecer")}</button>
            </div>
          </div>
        </div>
        <p className="st-muted text-xs">{tt("Los cambios se aplican a todos los párrafos con ese estilo, también al exportar a Word.")}</p>
        <div className="st-dialog-actions">
          <button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button>
          <button type="button" className="st-action is-primary" onClick={() => { const clean = Object.fromEntries(Object.entries(draft).filter(([, v]) => v && Object.keys(v).length)) as DocStyles; onSave(Object.keys(clean).length ? clean : undefined); onClose(); }}>{tt("Guardar estilos")}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function HeaderFooterDialog({ open, settings, onClose, onSave }: { open: boolean; settings: PageSettings; onClose: () => void; onSave: (p: Partial<PageSettings>) => void }) {
  const [header, setHeader] = useState("");
  const [footer, setFooter] = useState("");
  const [first, setFirst] = useState(false);
  const [target, setTarget] = useState<"header" | "footer">("footer");
  useEffect(() => { if (open) { setHeader(settings.header ?? ""); setFooter(settings.footer ?? ""); setFirst(!!settings.differentFirst); } }, [open, settings]);
  const add = (token: string) => (target === "header" ? setHeader((v) => `${v}${token}`) : setFooter((v) => `${v}${token}`));
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog">
        <DialogTitle>{tt("Encabezado y pie de página")}</DialogTitle>
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); onSave({ header, footer, differentFirst: first }); onClose(); }}>
          <label className="flex flex-col gap-1 text-xs">{tt("Encabezado")}
            <input className="st-input" value={header} onFocus={() => setTarget("header")} onChange={(e) => setHeader(e.target.value)} placeholder={tt("Informe trimestral | | {fecha}")} />
          </label>
          <label className="flex flex-col gap-1 text-xs">{tt("Pie de página")}
            <input className="st-input" value={footer} onFocus={() => setTarget("footer")} onChange={(e) => setFooter(e.target.value)} placeholder={tt("Página {página} de {páginas}")} />
          </label>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="st-muted">{tt("Insertar en el")} {target === "header" ? "encabezado" : "pie"}:</span>
            {FIELDS.map((f) => <button key={f.token} type="button" className="st-action" onClick={() => add(f.token)}>{f.label}</button>)}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="st-muted">{tt("Rápido:")}</span>
            <button type="button" className="st-action" onClick={() => setFooter("{página}")}>{tt("Número centrado")}</button>
            <button type="button" className="st-action" onClick={() => setFooter("| Página {página} de {páginas}")}>{tt("Página X de Y a la derecha")}</button>
            <button type="button" className="st-action" onClick={() => setHeader("{título} | {fecha}")}>{tt("Título y fecha arriba")}</button>
          </div>
          <p className="st-muted text-xs leading-relaxed">{tt("Separa con «|» lo que va a la izquierda, al centro y a la derecha. Un texto solo se centra; dos se reparten a los lados.")}</p>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={first} onChange={(e) => setFirst(e.target.checked)} /> {tt("Primera página diferente (sin encabezado ni pie, para portadas)")}</label>
          <div className="st-dialog-actions"><button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button><button type="submit" className="st-action is-primary">{tt("Aplicar")}</button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FootnoteDialog({ note, onClose, onSave }: { note: { pos: number | null; text: string } | null; onClose: () => void; onSave: (t: string) => void }) {
  const [text, setText] = useState("");
  useEffect(() => { if (note) setText(note.text); }, [note]);
  return (
    <Dialog open={!!note} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog">
        <DialogTitle>{note?.pos == null ? tt("Nueva nota al pie") : tt("Editar nota al pie")}</DialogTitle>
        <form onSubmit={(e) => { e.preventDefault(); onSave(text); }}>
          <textarea autoFocus rows={3} className="st-input w-full" aria-label={tt("Texto de la nota")} value={text} onChange={(e) => setText(e.target.value)} />
          {note?.pos != null && <p className="st-muted mt-2 text-xs">{tt("Déjala vacía para eliminar la nota.")}</p>}
          <div className="st-dialog-actions"><button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button><button type="submit" className="st-action is-primary">{note?.pos == null ? tt("Insertar") : tt("Guardar")}</button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LinkDialog({ open, editor, onClose }: { open: boolean; editor: Editor | null; onClose: () => void }) {
  const [url, setUrl] = useState("");
  useEffect(() => { if (open) setUrl((editor?.getAttributes("link").href as string) ?? ""); }, [open, editor]);
  const apply = () => {
    const v = url.trim();
    if (!v) editor?.chain().focus().unsetLink().run();
    else editor?.chain().focus().extendMarkRange("link").setLink({ href: /^(https?:|mailto:)/i.test(v) ? v : `https://${v}` }).run();
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog">
        <DialogTitle>{tt("Enlace")}</DialogTitle>
        <form onSubmit={(e) => { e.preventDefault(); apply(); }}>
          <input autoFocus className="st-input w-full" placeholder="https://ejemplo.com" aria-label={tt("Dirección del enlace")} value={url} onChange={(e) => setUrl(e.target.value)} />
          <p className="st-muted mt-2 text-xs">{tt("Déjalo vacío para quitar el enlace.")}</p>
          <div className="st-dialog-actions"><button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button><button type="submit" className="st-action is-primary">{tt("Aplicar")}</button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type ExportType = "docx" | "txt" | "atelier" | "pdf" | "odt" | "md";

type MenuArgs = {
  review: ReviewTab | null; setReview: (v: ReviewTab | null) => void; newComment: () => void; saveVersion: () => void;
  openDictionary: () => void;
  tracking: boolean; toggleTrack: () => void; finalView: boolean; setFinalView: (v: boolean) => void;
  editor: Editor | null; settings: PageSettings; setPage: (p: Partial<PageSettings>) => void;
  outline: boolean; setOutline: (v: boolean) => void; focus: boolean; setFocus: (v: boolean) => void; setFind: (v: boolean) => void;
  zoom: number; setZoom: (v: number) => void; create: (t?: string) => void; openLibrary: () => void; importDoc: () => void;
  exportFile: (t: ExportType) => void; insertImage: () => void; insertLink: () => void; insertEmbed: () => void; openCollab: () => void; saveNow: () => void; hasDoc: boolean;
  openStyles: () => void; paged: boolean; setPaged: (v: boolean) => void; openChrome: () => void; newNote: () => void;
  userTemplates: DocumentTemplate[]; openTemplates: () => void; openEquation: (display: boolean) => void;
  openSources: () => void; citeStyle: CiteStyle; setCiteStyle: (s: CiteStyle) => void;
  openMerge: () => void; mergeFields: string[]; mergePreview: boolean; canMerge: boolean; toggleMergePreview: () => void; finishMerge: (how: "doc" | "pdf") => void;
};

function useFolioMenus(a: MenuArgs): MenuDef[] {
  const theme = useTheme();
  const spell = useSpellMenuItems(a.openDictionary);
  const e = a.editor;
  const c = () => e!.chain().focus();
  const inTable = !!e?.isActive("table");
  return [
    { title: tt("Archivo"), items: [
      { label: tt("Nuevo documento"), run: () => a.create() },
      { sub: tt("Nuevo desde plantilla"), items: [
        ...DOCUMENT_TEMPLATES.map((t) => ({ label: t.name, run: () => a.create(t.id) })),
        ...(a.userTemplates.length ? ["-" as const, ...a.userTemplates.map((t) => ({ label: t.name, run: () => a.create(t.id) }))] : []),
      ] },
      { label: tt("Plantillas (guardar como plantilla)…"), run: a.openTemplates },
      { label: tt("Mis documentos…"), run: a.openLibrary },
      { label: tt("Colaborar…"), run: a.openCollab, disabled: !a.hasDoc },
      "-",
      { label: tt("Abrir o importar (Gremio, Word, ODT, Markdown, texto, HTML)…"), run: a.importDoc },
      { label: tt("Guardar ahora"), sc: `${mod}S`, run: a.saveNow },
      { sub: tt("Exportar"), items: [
        { label: tt("Documento de Gremio (.gremio)"), run: () => a.exportFile("atelier"), disabled: !a.hasDoc },
        { label: tt("PDF (.pdf)"), run: () => a.exportFile("pdf"), disabled: !a.hasDoc },
        { label: tt("Word (.docx)"), run: () => a.exportFile("docx"), disabled: !a.hasDoc },
        { label: tt("OpenDocument (.odt)"), run: () => a.exportFile("odt"), disabled: !a.hasDoc },
        { label: tt("Markdown (.md)"), run: () => a.exportFile("md"), disabled: !a.hasDoc },
        { label: tt("Texto (.txt)"), run: () => a.exportFile("txt"), disabled: !a.hasDoc },
      ] },
      "-",
      { label: tt("Imprimir…"), sc: `${mod}P`, run: () => window.print(), disabled: !a.hasDoc },
    ] },
    { title: tt("Edición"), items: [
      { label: tt("Deshacer"), sc: `${mod}Z`, run: () => c().undo().run(), disabled: !e?.can().undo() },
      { label: tt("Rehacer"), sc: `${mod}Y`, run: () => c().redo().run(), disabled: !e?.can().redo() },
      "-",
      { label: tt("Seleccionar todo"), sc: `${mod}A`, run: () => c().selectAll().run() },
      { label: tt("Buscar y reemplazar…"), sc: `${mod}H`, run: () => a.setFind(true) },
    ] },
    { title: tt("Ver"), items: [
      { label: tt("Índice"), checked: a.outline, run: () => a.setOutline(!a.outline) },
      { label: tt("Modo concentración"), sc: `${mod}${tt("Mayús")}+F`, checked: a.focus, run: () => a.setFocus(!a.focus) },
      { label: tt("Vista de páginas"), checked: a.paged, run: () => a.setPaged(!a.paged) },
      "-",
      { sub: tt("Zoom"), items: [75, 100, 125, 150].map((z) => ({ label: `${z} %`, checked: a.zoom === z, run: () => a.setZoom(z) })) },
      themeMenu(theme.pref, theme.darkPaper),
      languageMenu(),
    ] },
    { title: tt("Insertar"), items: [
      { label: tt("Imagen…"), run: a.insertImage },
      { label: tt("Dibujo o escena de la suite…"), run: a.insertEmbed, disabled: !e },
      { label: tt("Tabla 3 × 3"), run: () => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
      { label: tt("Enlace…"), sc: `${mod}K`, run: a.insertLink },
      { label: tt("Línea divisoria"), run: () => c().setHorizontalRule().run() },
      { label: tt("Ecuación…"), sc: "Alt+=", run: () => a.openEquation(false), disabled: !e },
      { label: tt("Ecuación en bloque…"), run: () => a.openEquation(true), disabled: !e },
      { label: tt("Cita…"), run: a.openSources, disabled: !e },
      "-",
      { label: tt("Salto de página"), sc: `${mod}Intro`, run: () => c().setPageBreak().run(), disabled: !e },
      { label: tt("Índice de contenidos"), run: () => c().insertTableOfContents().run(), disabled: !e },
      { label: tt("Nota al pie…"), sc: `${mod}Alt+F`, run: a.newNote, disabled: !e },
      { label: tt("Encabezado y pie de página…"), run: a.openChrome, disabled: !a.hasDoc },
      { label: tt("Números de página"), run: () => { a.setPage({ footer: a.settings.footer?.includes("{página}") ? a.settings.footer : "{página}" }); a.setPaged(true); }, disabled: !a.hasDoc },
    ] },
    { title: tt("Formato"), items: [
      { sub: tt("Estilo"), items: [
        ...STYLE_LIST.map((x) => ({ label: x.name, checked: currentStyle(e) === x.id, run: () => e?.commands.applyStyle(x.id) })),
        "-",
        { label: tt("Modificar estilos…"), run: a.openStyles, disabled: !a.hasDoc },
      ] },
      { sub: tt("Texto"), items: [
        { label: tt("Negrita"), sc: `${mod}B`, checked: e?.isActive("bold"), run: () => c().toggleBold().run() },
        { label: tt("Cursiva"), sc: `${mod}I`, checked: e?.isActive("italic"), run: () => c().toggleItalic().run() },
        { label: tt("Subrayado"), sc: `${mod}U`, checked: e?.isActive("underline"), run: () => c().toggleUnderline().run() },
        { label: tt("Tachado"), checked: e?.isActive("strike"), run: () => c().toggleStrike().run() },
      ] },
      { sub: tt("Alinear"), items: (["left", "center", "right", "justify"] as const).map((al) => ({ label: { left: tt("Izquierda"), center: tt("Centro"), right: tt("Derecha"), justify: tt("Justificado") }[al], checked: e?.isActive({ textAlign: al }), run: () => c().setTextAlign(al).run() })) },
      { label: tt("Lista con viñetas"), checked: e?.isActive("bulletList"), run: () => c().toggleBulletList().run() },
      { label: tt("Lista numerada"), checked: e?.isActive("orderedList"), run: () => c().toggleOrderedList().run() },
      "-",
      { label: tt("Borrar formato"), run: () => c().unsetAllMarks().clearNodes().run() },
    ] },
    { title: tt("Página"), items: [
      { sub: tt("Tamaño"), items: (Object.keys(PAGE_DIMENSIONS_PX) as PageSize[]).map((k) => ({ label: PAGE_DIMENSIONS_PX[k].label, checked: a.settings.size === k, run: () => a.setPage({ size: k }) })) },
      { sub: tt("Orientación"), items: [
        { label: tt("Vertical"), checked: a.settings.orientation === "portrait", run: () => a.setPage({ orientation: "portrait" }) },
        { label: tt("Horizontal"), checked: a.settings.orientation === "landscape", run: () => a.setPage({ orientation: "landscape" }) },
      ] },
      { sub: tt("Márgenes"), items: (Object.keys(MARGIN_PX) as MarginPreset[]).map((k) => ({ label: MARGIN_PX[k].label, checked: a.settings.margins === k, run: () => a.setPage({ margins: k }) })) },
      "-",
      { label: tt("Encabezado y pie de página…"), run: a.openChrome, disabled: !a.hasDoc },
      { label: tt("Insertar salto de página"), sc: `${mod}Intro`, run: () => c().setPageBreak().run(), disabled: !e },
    ] },
    { title: tt("Revisión"), items: [
      { label: tt("Nuevo comentario"), sc: `${mod}Alt+M`, run: a.newComment, disabled: !e || e.state.selection.empty, why: tt("Selecciona texto") },
      { label: tt("Panel de comentarios"), checked: a.review === "comments", run: () => a.setReview(a.review === "comments" ? null : "comments"), disabled: !a.hasDoc },
      "-",
      { label: tt("Control de cambios"), sc: `${mod}${tt("Mayús")}+E`, checked: a.tracking, run: a.toggleTrack, disabled: !a.hasDoc },
      { label: tt("Panel de cambios"), checked: a.review === "changes", run: () => a.setReview(a.review === "changes" ? null : "changes"), disabled: !a.hasDoc },
      { label: tt("Vista final (sin marcas)"), checked: a.finalView, run: () => a.setFinalView(!a.finalView), disabled: !a.hasDoc },
      { label: tt("Aceptar todos los cambios"), run: () => e?.commands.acceptChange(), disabled: !e },
      { label: tt("Rechazar todos los cambios"), run: () => e?.commands.rejectChange(), disabled: !e },
      "-",
      ...spell,
      "-",
      { label: tt("Guardar versión"), run: a.saveVersion, disabled: !a.hasDoc },
      { label: tt("Historial de versiones"), checked: a.review === "versions", run: () => a.setReview(a.review === "versions" ? null : "versions"), disabled: !a.hasDoc },
    ] },
    { title: tt("Referencias"), items: [
      { label: tt("Insertar cita…"), run: a.openSources, disabled: !e },
      { label: tt("Fuentes…"), run: a.openSources, disabled: !e },
      { label: tt("Insertar bibliografía"), run: () => c().insertBibliography().run(), disabled: !e },
      { sub: tt("Estilo de cita"), items: (Object.keys(STYLE_NAMES) as CiteStyle[]).map((k) => ({ label: STYLE_NAMES[k], checked: a.citeStyle === k, run: () => a.setCiteStyle(k) })) },
      "-",
      { label: tt("Combinar correspondencia…"), run: a.openMerge, disabled: !e },
      { sub: tt("Insertar campo de combinación"), items: a.mergeFields.length ? a.mergeFields.map((f) => ({ label: `«${f}»`, run: () => c().insertMergeField(f).run() })) : [{ label: tt("Primero elige los datos"), run: a.openMerge }] },
      { label: tt("Vista previa de la combinación"), checked: a.mergePreview, run: a.toggleMergePreview, disabled: !a.canMerge, why: tt("Elige los datos e inserta algún campo") },
      { label: tt("Combinar en documento nuevo"), run: () => a.finishMerge("doc"), disabled: !a.canMerge, why: tt("Elige los datos e inserta algún campo") },
      { label: tt("Combinar en PDF"), run: () => a.finishMerge("pdf"), disabled: !a.canMerge, why: tt("Elige los datos e inserta algún campo") },
    ] },
    { title: tt("Tabla"), items: [
      { label: tt("Insertar tabla 3 × 3"), run: () => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
      "-",
      { label: tt("Fila encima"), run: () => c().addRowBefore().run(), disabled: !inTable },
      { label: tt("Fila debajo"), run: () => c().addRowAfter().run(), disabled: !inTable },
      { label: tt("Columna a la izquierda"), run: () => c().addColumnBefore().run(), disabled: !inTable },
      { label: tt("Columna a la derecha"), run: () => c().addColumnAfter().run(), disabled: !inTable },
      "-",
      { label: tt("Eliminar fila"), run: () => c().deleteRow().run(), disabled: !inTable },
      { label: tt("Eliminar columna"), run: () => c().deleteColumn().run(), disabled: !inTable },
      { label: tt("Eliminar tabla"), run: () => c().deleteTable().run(), disabled: !inTable },
    ] },
  ];
}
