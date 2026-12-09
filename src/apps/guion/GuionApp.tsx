import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { useNavigate } from "react-router-dom";
import { Clapperboard, Download, Focus, Hash, ListTree, PanelRight, PenLine, Redo2, Undo2, Workflow } from "lucide-react";
import { toast, Toaster } from "sonner";
import { ActionButton, AppFrame, AppHeader, ModeSwitch, StatusBar, ToolButton, ToolGroup, Toolbar, ZoomControl } from "@/suite/shell/AppShell";
import { Library } from "@/suite/shell/Library";
import { mod, type MenuDef } from "@/suite/shell/menu";
import { themeMenu, languageMenu, useTheme } from "@/suite/theme";
import { DictionaryDialog, useSpellMenuItems } from "@/suite/spell/SpellMenu";
import { setElement, toggleDual } from "./editor/schema";
import { availableIn, keyElements, renumberComic } from "./lib/formats";
import { FindReplace, type FindScope } from "@/suite/shell/FindReplace";
import { exportFDX, exportFountain, exportScreenplayPDF, importScript } from "./lib/io";
import { addImportedDoc, blankDocument, createDoc, createSnapshot, deleteDoc, duplicateDoc, elementLabel, flush, loadLibrary, openDoc, patchDoc, recordActivity, renameDoc, SCRIPT_ELEMENTS, useGuion, useScenes } from "./lib/store";
import type { BlockType, ScreenplayDocument } from "./lib/types";
import { PromptDialog } from "./ui";
import { exportScriptDocx, guionFromAtelier, guionToAtelier, guionToFolioAtelier } from "./lib/atelier";
import { downloadAtelier, isAtelierName, readAtelierFile } from "@/suite/storage/atelier";
import { clearMenuParam, menuRequested, putInbox, takeDocParam, takeInbox } from "@/suite/storage/registry";
import { forgetRoom, newRoomId, rememberRoom, roomDoc, takeRoomParam } from "@/suite/collab/session";
import { useCollabSession } from "@/suite/collab/useCollab";
import { CollabBadge, CollabDialog } from "@/suite/collab/CollabDialog";
import { startGuionCollab } from "./lib/collab";
import { BoardView, OutlineView, ProfilesView, StatsView } from "./views/PlanViews";
import { BeatBoardView, TimelineView } from "./views/StoryViews";
import { AVView, BreakdownView, DoodView, ReportsView, ScheduleView, ShotsView, StoryboardView } from "./views/ProduceViews";
import { addGuionComment, jumpToBlock, WriteView, type WriteUI } from "./views/WriteView";
import { tt } from "@/suite/i18n";
import { isCompact } from "@/suite/useCompact";
import "./guion.css";

type Mode = "write" | "plan" | "produce";
const SUBVIEWS: Record<Mode, { id: string; label: string }[]> = {
  write: [{ id: "script", label: tt("Guion") }, { id: "av", label: tt("Dos columnas (AV)") }],
  plan: [{ id: "board", label: tt("Tarjetas") }, { id: "beats", label: tt("Beat board") }, { id: "timeline", label: tt("Línea de tiempo") }, { id: "outline", label: tt("Escaleta") }, { id: "characters", label: tt("Personajes") }, { id: "locations", label: tt("Localizaciones") }, { id: "stats", label: tt("Estadísticas") }],
  produce: [{ id: "breakdown", label: tt("Desglose") }, { id: "shots", label: tt("Planos") }, { id: "storyboard", label: tt("Storyboard") }, { id: "schedule", label: tt("Plan de rodaje") }, { id: "dood", label: tt("DOOD") }, { id: "reports", label: tt("Informes") }],
};
const TEMPLATES = [
  { id: "film", name: tt("Largometraje o corto"), kind: tt("Formato cinematográfico"), description: tt("Encabezados, acción y diálogo."), tag: tt("Cine") },
  { id: "tv-hour", name: tt("Serie de una hora"), kind: tt("Drama de televisión"), description: tt("Teaser y cuatro actos."), tag: tt("TV") },
  { id: "multicam", name: tt("Comedia multicámara"), kind: tt("Sitcom en dos actos"), description: tt("Diálogo a doble espacio."), tag: tt("TV") },
  { id: "theatre", name: tt("Obra de teatro"), kind: tt("Escritura dramática"), description: tt("Actos, escenas y acotaciones."), tag: tt("Teatro") },
  { id: "audio", name: tt("Audio o pódcast"), kind: tt("Ficción sonora"), description: tt("Sonido, música y narración."), tag: tt("Audio") },
  { id: "comic", name: tt("Cómic o novela gráfica"), kind: tt("Narrativa secuencial"), description: tt("Páginas, viñetas y globos."), tag: tt("Cómic") },
  { id: "sample", name: tt("La última luz"), kind: tt("Proyecto de ejemplo"), description: tt("Explora todas las herramientas."), tag: tt("Ejemplo") },
];

const loadUI = (): { mode: Mode; sub: Record<Mode, string>; write: WriteUI } => {
  const def = { mode: "write" as Mode, sub: { write: "script", plan: "board", produce: "breakdown" }, write: { navigator: true, inspector: true, sceneNumbers: true, zoom: 100, tab: "scene" as const } };
  let ui = def;
  try { const s = JSON.parse(localStorage.getItem("guion:ui") ?? "null"); if (s) ui = { ...def, ...s, sub: { ...def.sub, ...s.sub }, write: { ...def.write, ...s.write } }; } catch { /* valores por defecto */ }
  // En pantallas estrechas los paneles se superponen al guion: se empieza sin ellos.
  return isCompact() ? { ...ui, write: { ...ui.write, navigator: false, inspector: false } } : ui;
};

export default function GuionApp() {
  const loaded = useGuion((s) => s.loaded);
  const doc = useGuion((s) => s.doc);
  // Guion compartido: sala abierta mientras esté abierto.
  const openRoom = useCollabSession(doc?.collab?.room, doc?.collab?.server ?? "");
  const [collabOpen, setCollabOpen] = useState(false);
  useEffect(() => {
    if (!openRoom) return;
    return startGuionCollab(openRoom, !!useGuion.getState().doc?.collab?.host);
  }, [openRoom]);
  const shareDoc = (server: string) => {
    if (!doc) return;
    const room = newRoomId();
    patchDoc({ collab: { room, ...(server ? { server } : {}), host: true } });
    rememberRoom("guion", room, doc.id);
    toast.success(tt("Guion compartido. Copia el enlace para invitar."));
  };
  const stopSharing = () => {
    const room = doc?.collab?.room;
    if (!room) return;
    patchDoc({ collab: undefined });
    rememberRoom("guion", room, null);
    void forgetRoom(room);
    setCollabOpen(false);
    toast.info(tt("El guion ya no se comparte. Tu copia se queda como está."));
  };
  const index = useGuion((s) => s.index);
  const save = useGuion((s) => s.save);
  const error = useGuion((s) => s.error);
  const [library, setLibrary] = useState(menuRequested);
  useEffect(clearMenuParam, []);
  const [ui, setUIState] = useState(loadUI);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [pages, setPages] = useState(1);
  const [naming, setNaming] = useState(false);
  const [find, setFind] = useState(false);
  const [dictOpen, setDictOpen] = useState(false);
  /** Modo concentración: solo la página, sin barras ni paneles; el párrafo actual resaltado y centrado. */
  const [focus, setFocus] = useState(false);
  const [, force] = useState(0);
  const importRef = useRef<HTMLInputElement>(null);

  const navigate = useNavigate();
  const booted = useRef(false);
  // Carga inicial: `?doc=` del menú principal y la bandeja (archivos enviados desde otra app).
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    void (async () => {
      await loadLibrary(takeDocParam());
      // Enlace de invitación (?room=): se abre la copia local de esa sala o se crea una.
      const invite = takeRoomParam();
      if (invite) {
        const known = roomDoc("guion", invite.room);
        if (known && useGuion.getState().index.some((e) => e.id === known)) await openDoc(known);
        else {
          const d = { ...blankDocument("Guion compartido"), collab: { room: invite.room, ...(invite.server ? { server: invite.server } : {}), host: false } };
          await addImportedDoc(d);
          rememberRoom("guion", invite.room, useGuion.getState().doc?.id ?? d.id);
          toast.success(tt("Te has unido al guion compartido"));
        }
      }
      const inbox = await takeInbox("guion");
      if (!inbox) return;
      try { const d = guionFromAtelier(inbox); await addImportedDoc(d); toast.success(tt("Abierto «{0}»", d.title)); }
      catch (e) { toast.error(e instanceof Error ? e.message : tt("No se pudo abrir el archivo")); }
    })();
  }, []);
  useEffect(() => { localStorage.setItem("guion:ui", JSON.stringify(ui)); }, [ui]);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush); document.addEventListener("visibilitychange", hide);
    return () => { flush(); window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", hide); };
  }, []);
  useEffect(() => { if (loaded && !doc) setLibrary(true); }, [loaded, doc]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && e.altKey && e.code === "KeyM") { e.preventDefault(); commentRef.current(); return; }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && k === "f") { e.preventDefault(); setUIState((u) => ({ ...u, mode: "write", sub: { ...u.sub, write: "script" } })); setFocus((f) => !f); return; }
      if (e.key === "Escape" && !document.querySelector("[role=dialog]")) setFocus(false);
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (k === "f" || k === "h")) { e.preventDefault(); setUIState((u) => ({ ...u, mode: "write", sub: { ...u.sub, write: "script" } })); setFind(true); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  // La barra de herramientas refleja el elemento del cursor.
  useEffect(() => {
    if (!editor) return;
    const f = () => force((n) => n + 1);
    editor.on("selectionUpdate", f); editor.on("transaction", f);
    return () => { editor.off("selectionUpdate", f); editor.off("transaction", f); };
  }, [editor]);

  // Meta diaria: páginas escritas hoy respecto al principio del día.
  const onPages = useCallback((n: number) => {
    setPages(n);
    const d = useGuion.getState().doc;
    if (!d) return;
    const key = `guion:day:${d.id}:${new Date().toISOString().slice(0, 10)}`;
    const start = Number(localStorage.getItem(key) ?? NaN);
    if (Number.isNaN(start)) { localStorage.setItem(key, String(n)); return; }
    if (n - start > 0) recordActivity(n - start);
  }, []);

  const setUI = (p: Partial<typeof ui>) => setUIState((u) => ({ ...u, ...p }));
  const setWrite = useCallback((p: Partial<WriteUI>) => setUIState((u) => ({ ...u, write: { ...u.write, ...p } })), []);
  const go = (mode: Mode, sub?: string) => setUIState((u) => ({ ...u, mode, sub: sub ? { ...u.sub, [mode]: sub } : u.sub }));
  const openScene = (id: string) => { go("write", "script"); setTimeout(() => jumpToBlock(editorRef.current, id), 60); };
  const editorRef = useRef(editor); editorRef.current = editor;

  const doImport = async (file: File) => {
    try {
      if (isAtelierName(file.name)) {
        const f = await readAtelierFile(file);
        if (f.kind === "vector") { await putInbox(f); navigate("/vector?inbox"); return; }
        const d = guionFromAtelier(f);
        await addImportedDoc(d); setLibrary(false); go("write", "script");
        toast.success(f.kind === "folio" ? tt("Documento convertido en guion: «{0}»", d.title) : tt("Abierto «{0}»", d.title));
        return;
      }
      const d = await importScript(file); await addImportedDoc(d); setLibrary(false); go("write", "script"); toast.success(tt("Importado «{0}»", d.title));
    } catch (e) { toast.error(e instanceof Error ? e.message : tt("No se pudo importar el archivo")); }
  };
  const sendToFolio = async () => {
    if (!doc) return;
    flush();
    await putInbox(guionToFolioAtelier(doc));
    navigate("/folio?inbox");
  };
  const newDoc = async (kind?: string) => { await createDoc(kind); setLibrary(false); go("write", "script"); };

  const currentEl = (editor?.state.selection.$from.parent.attrs.el as BlockType | undefined) ?? "action";
  const setEl = (el: BlockType) => { if (editor) { setElement(editor.state, editor.view.dispatch, el); editor.commands.focus(); } };
  const dual = () => { if (!editor) return; const msg = toggleDual(editor.state, editor.view.dispatch); if (msg) toast.info(msg); editor.commands.focus(); };
  const openFind = () => { go("write", "script"); setFind(true); };
  const comment = () => { if (!addGuionComment(editor, () => setWrite({ inspector: true, tab: "comments" }))) toast.info(tt("Selecciona el texto del guion que quieres comentar.")); };
  const commentRef = useRef(comment);
  commentRef.current = comment;
  const menus = useMenus({ openDictionary: () => setDictOpen(true), focus, setFocus: (v: boolean) => { if (v) go("write", "script"); setFocus(v); }, comment, doc, editor, ui, setWrite, go, newDoc, dual, openFind, importDoc: () => importRef.current?.click(), openLibrary: () => setLibrary(true), openCollab: () => setCollabOpen(true), saveVersion: () => setNaming(true), setEl, currentEl, sendToFolio: () => void sendToFolio() });

  const items = useMemo(() => index.map((e) => ({ id: e.id, title: e.title, updatedAt: e.updatedAt, preview: e.preview, meta: e.meta })), [index]);

  const focusing = focus && !library && !!doc && ui.mode === "write" && ui.sub.write === "script";
  // En concentración, la línea en la que se escribe se mantiene a media altura (máquina de escribir).
  useEffect(() => {
    if (!focusing || !editor) return;
    const center = () => {
      const { node } = editor.view.domAtPos(editor.state.selection.from);
      const el = (node.nodeType === 1 ? node as HTMLElement : node.parentElement)?.closest(".gs-el");
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    };
    center();
    editor.on("selectionUpdate", center);
    return () => { editor.off("selectionUpdate", center); };
  }, [focusing, editor]);
  if (!loaded) return <AppFrame app="guion"><div className="grid flex-1 place-items-center st-muted">{tt("Abriendo tus guiones…")}</div></AppFrame>;

  const showLibrary = library || !doc;
  const sub = ui.sub[ui.mode];
  return (
    <AppFrame app="guion" title={showLibrary ? tt("Guiones") : doc?.title} className={focusing ? "is-focus gs-focus" : undefined}>
      <Toaster position="bottom-center" richColors closeButton />
      <input ref={importRef} type="file" accept=".gremio,.atelier,.fountain,.spmd,.fdx,.txt" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void doImport(f); e.target.value = ""; }} />
      {focusing && <button type="button" className="st-action gs-exit-focus no-print" onClick={() => setFocus(false)} title={tt("Esc")}><Focus size={14} /> {tt("Salir de concentración")}</button>}
      {!focusing && !showLibrary && <AppHeader
        app="guion"
        onAppClick={() => doc && setLibrary(!library)}
        title={showLibrary ? tt("Mis guiones") : doc!.title}
        onTitle={showLibrary ? undefined : (t) => patchDoc({ title: t })}
        titlePlaceholder={tt("Guion sin título")}
        save={showLibrary ? undefined : save}
        saveTip={save === "error" ? error : tt("Se guarda automáticamente en este navegador")}
        menus={showLibrary ? undefined : menus}
        center={showLibrary ? undefined : (
          <ModeSwitch label={tt("Modo de trabajo")} value={ui.mode} onChange={(m) => go(m)} options={[
            { id: "write", label: tt("Escribir"), icon: <PenLine /> },
            { id: "plan", label: tt("Planificar"), icon: <Workflow /> },
            { id: "produce", label: tt("Producir"), icon: <Clapperboard /> },
          ]} />
        )}
        actions={showLibrary
          ? doc && <ActionButton onClick={() => setLibrary(false)}>{tt("Volver al guion")}</ActionButton>
          : <><CollabBadge session={openRoom} onClick={() => setCollabOpen(true)} /><ActionButton primary onClick={() => void exportScreenplayPDF(doc!)} title={tt("Exportar el guion en PDF con formato profesional")}><Download /> PDF</ActionButton></>}
      />}

      {showLibrary ? (
        <Library back={doc ? { label: tt("Volver al guion"), onClick: () => setLibrary(false) } : undefined} app="guion" heading={tt("Mis guiones")} newLabel={tt("Nuevo guion")} items={items} templates={TEMPLATES} thumb="script"
          accept=".gremio,.atelier,.fountain,.spmd,.fdx,.txt" onImport={(f) => void doImport(f)}
          onOpen={(id) => { void openDoc(id).then(() => { setLibrary(false); go("write", "script"); }); }}
          onCreate={(t) => void newDoc(t)} onDuplicate={(id) => void duplicateDoc(id)} onRename={(id, t) => void renameDoc(id, t)} onDelete={(id) => void deleteDoc(id)} />
      ) : <>
        {!focusing && <Toolbar>
          <ToolGroup>
            {SUBVIEWS[ui.mode].map((v) => <button key={v.id} type="button" className={`st-tool ${sub === v.id ? "is-on" : ""}`} onClick={() => go(ui.mode, v.id)}>{v.label}</button>)}
          </ToolGroup>
          {ui.mode === "write" && sub === "script" && <>
            <ToolGroup>
              <ToolButton title={tt("Deshacer ({0}Z)", mod)} disabled={!editor?.can().undo()} onClick={() => editor?.chain().focus().undo().run()}><Undo2 /></ToolButton>
              <ToolButton title={tt("Rehacer ({0}Shift+Z)", mod)} disabled={!editor?.can().redo()} onClick={() => editor?.chain().focus().redo().run()}><Redo2 /></ToolButton>
            </ToolGroup>
            <ToolGroup>
              <select className="st-select w-36" aria-label={tt("Elemento")} title={tt("Elemento del párrafo (Tab cambia, Intro pasa al siguiente)")} value={currentEl} onChange={(e) => setEl(e.target.value as BlockType)}>
                {SCRIPT_ELEMENTS.filter((x) => availableIn(doc?.format, x.type)).map((x) => <option key={x.type} value={x.type}>{x.label}</option>)}
              </select>
              {keyElements(doc?.format).slice(0, 6).map((t) => (
                <ToolButton key={t} active={currentEl === t} title={tt("{0} ({1}Alt+{2})", elementLabel(t), mod, keyElements(doc?.format).indexOf(t) + 1)} onMouseDown={(e) => e.preventDefault()} onClick={() => setEl(t)}>{elementLabel(t)}</ToolButton>
              ))}
            </ToolGroup>
            <span className="flex-1" />
            <ToolButton active={ui.write.sceneNumbers} title={tt("Números de escena")} onClick={() => setWrite({ sceneNumbers: !ui.write.sceneNumbers })}><Hash /></ToolButton>
            <ToolButton active={ui.write.navigator} title={tt("Navegador de escenas")} onClick={() => setWrite({ navigator: !ui.write.navigator })}><ListTree /></ToolButton>
            <ToolButton active={ui.write.inspector} title={tt("Inspector")} onClick={() => setWrite({ inspector: !ui.write.inspector })}><PanelRight /></ToolButton>
          </>}
        </Toolbar>}

        {ui.mode === "write" && sub === "script" && <WriteView ui={focusing ? { ...ui.write, navigator: false, inspector: false } : ui.write} setUI={setWrite} editor={editor} setEditor={setEditor} onPages={onPages} />}
        {find && ui.mode === "write" && sub === "script" && <FindReplace editor={editor} onClose={() => { setFind(false); editor?.commands.focus(); }} scopes={findScopes(editor)} />}
        {ui.mode === "write" && sub === "av" && <AVView />}
        {ui.mode === "plan" && sub === "board" && <BoardView onOpenScene={openScene} />}
        {ui.mode === "plan" && sub === "beats" && <BeatBoardView onOpenScene={openScene} />}
        {ui.mode === "plan" && sub === "timeline" && <TimelineView onOpenScene={openScene} />}
        {ui.mode === "plan" && sub === "outline" && <OutlineView onOpenScene={openScene} />}
        {ui.mode === "plan" && sub === "characters" && <ProfilesView kind="characters" />}
        {ui.mode === "plan" && sub === "locations" && <ProfilesView kind="locations" />}
        {ui.mode === "plan" && sub === "stats" && <StatsView />}
        {ui.mode === "produce" && sub === "breakdown" && <BreakdownView />}
        {ui.mode === "produce" && sub === "shots" && <ShotsView />}
        {ui.mode === "produce" && sub === "storyboard" && <StoryboardView />}
        {ui.mode === "produce" && sub === "schedule" && <ScheduleView />}
        {ui.mode === "produce" && sub === "dood" && <DoodView />}
        {ui.mode === "produce" && sub === "reports" && <ReportsView />}

        {!focusing && <GuionStatus doc={doc!} pages={pages} el={ui.mode === "write" && sub === "script" ? currentEl : null} zoom={ui.write.zoom} setZoom={(z) => setWrite({ zoom: z })} />}
      </>}
      <DictionaryDialog open={dictOpen} onClose={() => setDictOpen(false)} />
      {collabOpen && doc && <CollabDialog kind="guion" shared={doc.collab} session={openRoom} onShare={shareDoc} onStop={stopSharing} onClose={() => setCollabOpen(false)} />}
      <PromptDialog open={naming} title={tt("Guardar versión")} label={tt("Nombre de la versión")} initial={`Borrador ${(doc?.history.length ?? 0) + 1}`} confirm="Guardar" onClose={() => setNaming(false)} onSubmit={(n) => { createSnapshot(n); toast.success(tt("Versión guardada")); }} />
    </AppFrame>
  );
}

function GuionStatus({ doc, pages, el, zoom, setZoom }: { doc: ScreenplayDocument; pages: number; el: BlockType | null; zoom: number; setZoom: (z: number) => void }) {
  const scenes = useScenes();
  const rev = doc.revisions.find((r) => r.id === doc.activeRevisionId);
  const today = doc.activity.find((a) => a.date === new Date().toISOString().slice(0, 10))?.pages ?? 0;
  return (
    <StatusBar right={<>{el && <span>{tt("Tab cambia de elemento · Intro pasa al siguiente")}</span>}<ZoomControl value={zoom} onChange={setZoom} min={60} max={160} /></>}>
      <strong>{pages} {pages === 1 ? tt("página") : tt("páginas")}</strong>
      <span>{scenes.length} {tt("escenas")}</span>
      <span>≈ {pages} min</span>
      {el && <span>{tt("Elemento:")} <strong>{elementLabel(el)}</strong></span>}
      {rev && <span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-full border" style={{ background: rev.color }} />{tt("Revisión")} {rev.name}{doc.pagesLocked ? tt(" · páginas bloqueadas") : ""}</span>}
      <span title={tt("Páginas escritas hoy frente a la meta diaria")}>{tt("Hoy")} {today}/{doc.dailyGoal} {tt("pág.")}</span>
    </StatusBar>
  );
}

type MenuArgs = {
  doc: ScreenplayDocument | null; editor: Editor | null; ui: ReturnType<typeof loadUI>; setWrite: (p: Partial<WriteUI>) => void;
  go: (m: Mode, sub?: string) => void; newDoc: (k?: string) => void; importDoc: () => void; openLibrary: () => void; openCollab: () => void; saveVersion: () => void;
  setEl: (el: BlockType) => void; currentEl: BlockType; sendToFolio: () => void; dual: () => void; openFind: () => void; comment: () => void;
  focus: boolean; setFocus: (v: boolean) => void; openDictionary: () => void;
};

/** Ámbitos del buscador: por tipo de elemento y por personaje (sus diálogos). */
function findScopes(editor: Editor | null): FindScope[] {
  const el = (types: string[]) => (n: { attrs: Record<string, unknown> }) => types.includes(String(n.attrs.el));
  const scopes: FindScope[] = [
    { id: "dialogue", label: tt("Solo diálogos"), test: el(["dialogue", "parenthetical"]) },
    { id: "action", label: tt("Solo acción"), test: el(["action"]) },
    { id: "sceneHeading", label: tt("Solo encabezados"), test: el(["sceneHeading"]) },
    { id: "character", label: tt("Solo nombres de personaje"), test: el(["character"]) },
  ];
  if (!editor) return scopes;
  // Diálogos de un personaje concreto: se precalcula a qué intervención pertenece cada párrafo.
  const owner = new Map<unknown, string>();
  const names = new Set<string>();
  let who = "";
  editor.state.doc.forEach((n) => {
    const t = String(n.attrs.el);
    if (t === "character") { who = n.textContent.replace(/\(.*?\)/g, "").replace(/\^$/, "").trim().toUpperCase(); if (who) names.add(who); }
    else if (t !== "dialogue" && t !== "parenthetical") who = "";
    else if (who) owner.set(n.attrs.id, who);
  });
  for (const name of [...names].sort()) scopes.push({ id: `who:${name}`, label: tt("Diálogos de {0}", name), test: (n) => owner.get(n.attrs.id) === name });
  return scopes;
}

function useMenus(a: MenuArgs): MenuDef[] {
  const theme = useTheme();
  const spell = useSpellMenuItems(a.openDictionary);
  const d = a.doc;
  const w = a.ui.write;
  return [
    { title: tt("Archivo"), items: [
      { label: tt("Nuevo guion"), run: () => a.newDoc() },
      { sub: tt("Nuevo desde plantilla"), items: TEMPLATES.map((t) => ({ label: t.name, run: () => a.newDoc(t.id) })) },
      { label: tt("Mis guiones…"), run: a.openLibrary },
      { label: tt("Colaborar…"), run: a.openCollab },
      "-",
      { label: tt("Abrir o importar (Gremio, Fountain, Final Draft, texto)…"), run: a.importDoc },
      { label: tt("Guardar versión…"), run: a.saveVersion },
      { sub: tt("Exportar"), items: [
        { label: "PDF", run: () => d && void exportScreenplayPDF(d) },
        { label: tt("PDF sin portada"), run: () => d && void exportScreenplayPDF(d, { titlePage: false }) },
        { label: tt("PDF de páginas cambiadas"), run: () => d && void exportScreenplayPDF(d, { changedOnly: true }) },
        { label: tt("PDF con páginas revisadas en color"), run: () => d && void exportScreenplayPDF(d, { tint: true }) },
        "-",
        { label: tt("Fountain (.fountain)"), run: () => d && exportFountain(d) },
        { label: tt("Final Draft (.fdx)"), run: () => d && exportFDX(d) },
        { label: tt("Word (.docx)"), run: () => d && void exportScriptDocx(d) },
        "-",
        { label: tt("Documento de Gremio (.gremio)"), run: () => d && downloadAtelier(guionToAtelier(d)) },
      ] },
      { label: tt("Enviar a Pardo"), run: a.sendToFolio, disabled: !d },
    ] },
    { title: tt("Edición"), items: [
      { label: tt("Deshacer"), sc: `${mod}Z`, run: () => a.editor?.chain().focus().undo().run(), disabled: !a.editor?.can().undo() },
      { label: tt("Rehacer"), sc: `${mod}Shift+Z`, run: () => a.editor?.chain().focus().redo().run(), disabled: !a.editor?.can().redo() },
      "-",
      { label: tt("Seleccionar todo"), sc: `${mod}A`, run: () => a.editor?.chain().focus().selectAll().run() },
      { label: tt("Buscar y reemplazar…"), sc: `${mod}F`, run: a.openFind, disabled: !d },
      { label: tt("Renombrar personaje…"), run: () => a.go("plan", "characters") },
    ] },
    { title: tt("Elemento"), items: [
      ...SCRIPT_ELEMENTS.filter((e) => availableIn(d?.format, e.type)).map((e) => ({ label: e.label, checked: a.currentEl === e.type, sc: keyElements(d?.format).includes(e.type) ? `${mod}Alt+${keyElements(d?.format).indexOf(e.type) + 1}` : undefined, run: () => { a.go("write", "script"); setTimeout(() => a.setEl(e.type)); }, disabled: !a.editor })),
      "-",
      { label: tt("Diálogo simultáneo"), sc: `${mod}Shift+D`, run: a.dual, disabled: !a.editor },
    ] },
    { title: tt("Formato"), items: [
      ...([["film", tt("Cine (estándar)")], ["multicam", tt("Comedia multicámara")], ["theatre", tt("Teatro")], ["audio", tt("Audio o pódcast")], ["comic", tt("Cómic")]] as const).map(([f, label]) => ({ label, checked: d?.format === f, run: () => d && patchDoc({ format: f, ...(f === "comic" ? { blocks: renumberComic(d.blocks) } : {}) }), disabled: !d })),
      "-",
      { label: tt("Papel carta (EE. UU.)"), checked: (d?.paper ?? "letter") === "letter", run: () => patchDoc({ paper: "letter" }), disabled: !d },
      { label: tt("Papel A4"), checked: d?.paper === "a4", run: () => patchDoc({ paper: "a4" }), disabled: !d },
    ] },
    { title: tt("Ver"), items: [
      { label: tt("Escribir"), checked: a.ui.mode === "write", run: () => a.go("write") },
      { label: tt("Planificar"), checked: a.ui.mode === "plan", run: () => a.go("plan") },
      { label: tt("Producir"), checked: a.ui.mode === "produce", run: () => a.go("produce") },
      "-",
      { label: tt("Navegador de escenas"), checked: w.navigator, run: () => a.setWrite({ navigator: !w.navigator }) },
      { label: tt("Inspector"), checked: w.inspector, run: () => a.setWrite({ inspector: !w.inspector }) },
      { label: tt("Modo concentración"), sc: `${mod}${tt("Mayús")}+F`, checked: a.focus, run: () => a.setFocus(!a.focus) },
      { label: tt("Números de escena"), checked: w.sceneNumbers, run: () => a.setWrite({ sceneNumbers: !w.sceneNumbers }) },
      { sub: tt("Zoom"), items: [75, 100, 125, 150].map((z) => ({ label: `${z} %`, checked: w.zoom === z, run: () => a.setWrite({ zoom: z }) })) },
      themeMenu(theme.pref, theme.darkPaper),
      languageMenu(),
    ] },
    { title: tt("Revisión"), items: [
      { label: tt("Nuevo comentario"), sc: `${mod}Alt+M`, run: a.comment, disabled: !a.editor || a.editor.state.selection.empty, why: tt("Selecciona texto del guion") },
      { label: tt("Comentarios"), run: () => { a.go("write", "script"); a.setWrite({ inspector: true, tab: "comments" }); } },
      "-",
      { label: tt("Panel de revisión"), run: () => { a.go("write", "script"); a.setWrite({ inspector: true, tab: "revision" }); } },
      { label: tt("Versiones"), run: () => { a.go("write", "script"); a.setWrite({ inspector: true, tab: "versions" }); } },
      "-",
      { label: tt("Bloquear páginas"), checked: d?.pagesLocked, run: () => d && patchDoc(d.pagesLocked ? { pagesLocked: false } : { pagesLocked: true, lockedPageBaseline: structuredClone(d.blocks) }) },
      { label: tt("Bloquear numeración de escenas"), checked: d?.sceneNumbersLocked, run: () => d && patchDoc(d.sceneNumbersLocked ? { sceneNumbersLocked: false } : { sceneNumbersLocked: true, lockedSceneBaseline: structuredClone(d.blocks) }) },
    ] },
    { title: tt("Herramientas"), items: [
      ...spell,
      "-",
      { label: tt("Lectura en voz alta"), run: () => { a.go("write", "script"); a.setWrite({ inspector: true, tab: "voice" }); } },
      { label: tt("Estadísticas y meta diaria"), run: () => a.go("plan", "stats") },
      { label: tt("Informes"), run: () => a.go("produce", "reports") },
    ] },
  ];
}
