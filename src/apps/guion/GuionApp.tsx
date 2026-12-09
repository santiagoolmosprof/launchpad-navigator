import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { useNavigate } from "react-router-dom";
import { Clapperboard, Download, Focus, Hash, ListTree, PanelRight, PenLine, Redo2, Undo2, Workflow } from "lucide-react";
import { toast, Toaster } from "sonner";
import { ActionButton, AppFrame, AppHeader, ModeSwitch, StatusBar, ToolButton, ToolGroup, Toolbar, ZoomControl } from "@/suite/shell/AppShell";
import { Library } from "@/suite/shell/Library";
import { mod, type MenuDef } from "@/suite/shell/menu";
import { themeMenu, useTheme } from "@/suite/theme";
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
import { putInbox, takeDocParam, takeInbox } from "@/suite/storage/registry";
import { forgetRoom, newRoomId, rememberRoom, roomDoc, takeRoomParam } from "@/suite/collab/session";
import { useCollabSession } from "@/suite/collab/useCollab";
import { CollabBadge, CollabDialog } from "@/suite/collab/CollabDialog";
import { startGuionCollab } from "./lib/collab";
import { BoardView, OutlineView, ProfilesView, StatsView } from "./views/PlanViews";
import { BeatBoardView, TimelineView } from "./views/StoryViews";
import { AVView, BreakdownView, DoodView, ReportsView, ScheduleView, ShotsView, StoryboardView } from "./views/ProduceViews";
import { addGuionComment, jumpToBlock, WriteView, type WriteUI } from "./views/WriteView";
import "./guion.css";

type Mode = "write" | "plan" | "produce";
const SUBVIEWS: Record<Mode, { id: string; label: string }[]> = {
  write: [{ id: "script", label: "Guion" }, { id: "av", label: "Dos columnas (AV)" }],
  plan: [{ id: "board", label: "Tarjetas" }, { id: "beats", label: "Beat board" }, { id: "timeline", label: "Línea de tiempo" }, { id: "outline", label: "Escaleta" }, { id: "characters", label: "Personajes" }, { id: "locations", label: "Localizaciones" }, { id: "stats", label: "Estadísticas" }],
  produce: [{ id: "breakdown", label: "Desglose" }, { id: "shots", label: "Planos" }, { id: "storyboard", label: "Storyboard" }, { id: "schedule", label: "Plan de rodaje" }, { id: "dood", label: "DOOD" }, { id: "reports", label: "Informes" }],
};
const TEMPLATES = [
  { id: "film", name: "Largometraje o corto", description: "Formato cinematográfico estándar con encabezados, acción y diálogo.", tag: "Cine" },
  { id: "tv-hour", name: "Serie de una hora", description: "Drama de televisión con teaser y cuatro actos.", tag: "TV" },
  { id: "multicam", name: "Comedia multicámara", description: "Sitcom en dos actos: diálogo a doble espacio y acción en mayúsculas.", tag: "TV" },
  { id: "theatre", name: "Obra de teatro", description: "Actos y escenas con acotaciones y diálogo.", tag: "Teatro" },
  { id: "audio", name: "Audio o pódcast", description: "Elementos de sonido y música para ficción sonora.", tag: "Audio" },
  { id: "comic", name: "Cómic o novela gráfica", description: "Páginas y viñetas numeradas solas, globos, cartelas y onomatopeyas.", tag: "Cómic" },
  { id: "sample", name: "Ejemplo: La última luz", description: "Un guion completo con tarjetas, planos y plan de rodaje para explorar.", tag: "Ejemplo" },
];

const loadUI = (): { mode: Mode; sub: Record<Mode, string>; write: WriteUI } => {
  const def = { mode: "write" as Mode, sub: { write: "script", plan: "board", produce: "breakdown" }, write: { navigator: true, inspector: true, sceneNumbers: true, zoom: 100, tab: "scene" as const } };
  try { const s = JSON.parse(localStorage.getItem("guion:ui") ?? "null"); return s ? { ...def, ...s, sub: { ...def.sub, ...s.sub }, write: { ...def.write, ...s.write } } : def; } catch { return def; }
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
    toast.success("Guion compartido. Copia el enlace para invitar.");
  };
  const stopSharing = () => {
    const room = doc?.collab?.room;
    if (!room) return;
    patchDoc({ collab: undefined });
    rememberRoom("guion", room, null);
    void forgetRoom(room);
    setCollabOpen(false);
    toast.info("El guion ya no se comparte. Tu copia se queda como está.");
  };
  const index = useGuion((s) => s.index);
  const save = useGuion((s) => s.save);
  const error = useGuion((s) => s.error);
  const [library, setLibrary] = useState(false);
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
          toast.success("Te has unido al guion compartido");
        }
      }
      const inbox = await takeInbox("guion");
      if (!inbox) return;
      try { const d = guionFromAtelier(inbox); await addImportedDoc(d); toast.success(`Abierto «${d.title}»`); }
      catch (e) { toast.error(e instanceof Error ? e.message : "No se pudo abrir el archivo"); }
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
        toast.success(f.kind === "folio" ? `Documento convertido en guion: «${d.title}»` : `Abierto «${d.title}»`);
        return;
      }
      const d = await importScript(file); await addImportedDoc(d); setLibrary(false); go("write", "script"); toast.success(`Importado «${d.title}»`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "No se pudo importar el archivo"); }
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
  const comment = () => { if (!addGuionComment(editor, () => setWrite({ inspector: true, tab: "comments" }))) toast.info("Selecciona el texto del guion que quieres comentar."); };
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
  if (!loaded) return <AppFrame app="guion"><div className="grid flex-1 place-items-center st-muted">Abriendo tus guiones…</div></AppFrame>;

  const showLibrary = library || !doc;
  const sub = ui.sub[ui.mode];
  return (
    <AppFrame app="guion" title={showLibrary ? "Guiones" : doc?.title} className={focusing ? "is-focus gs-focus" : undefined}>
      <Toaster position="bottom-center" richColors closeButton />
      <input ref={importRef} type="file" accept=".atelier,.fountain,.spmd,.fdx,.txt" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void doImport(f); e.target.value = ""; }} />
      {focusing && <button type="button" className="st-action gs-exit-focus no-print" onClick={() => setFocus(false)} title="Esc"><Focus size={14} /> Salir de concentración</button>}
      {!focusing && <AppHeader
        app="guion"
        onAppClick={() => doc && setLibrary(!library)}
        title={showLibrary ? "Mis guiones" : doc!.title}
        onTitle={showLibrary ? undefined : (t) => patchDoc({ title: t })}
        titlePlaceholder="Guion sin título"
        save={showLibrary ? undefined : save}
        saveTip={save === "error" ? error : "Se guarda automáticamente en este navegador"}
        menus={showLibrary ? undefined : menus}
        center={showLibrary ? undefined : (
          <ModeSwitch label="Modo de trabajo" value={ui.mode} onChange={(m) => go(m)} options={[
            { id: "write", label: "Escribir", icon: <PenLine /> },
            { id: "plan", label: "Planificar", icon: <Workflow /> },
            { id: "produce", label: "Producir", icon: <Clapperboard /> },
          ]} />
        )}
        actions={showLibrary
          ? doc && <ActionButton onClick={() => setLibrary(false)}>Volver al guion</ActionButton>
          : <><CollabBadge session={openRoom} onClick={() => setCollabOpen(true)} /><ActionButton primary onClick={() => void exportScreenplayPDF(doc!)} title="Exportar el guion en PDF con formato profesional"><Download /> PDF</ActionButton></>}
      />}

      {showLibrary ? (
        <Library app="guion" heading="Guiones" newLabel="Nuevo guion" items={items} templates={TEMPLATES} thumb="script"
          accept=".atelier,.fountain,.spmd,.fdx,.txt" onImport={(f) => void doImport(f)}
          onOpen={(id) => { void openDoc(id).then(() => { setLibrary(false); go("write", "script"); }); }}
          onCreate={(t) => void newDoc(t)} onDuplicate={(id) => void duplicateDoc(id)} onRename={(id, t) => void renameDoc(id, t)} onDelete={(id) => void deleteDoc(id)} />
      ) : <>
        {!focusing && <Toolbar>
          <ToolGroup>
            {SUBVIEWS[ui.mode].map((v) => <button key={v.id} type="button" className={`st-tool ${sub === v.id ? "is-on" : ""}`} onClick={() => go(ui.mode, v.id)}>{v.label}</button>)}
          </ToolGroup>
          {ui.mode === "write" && sub === "script" && <>
            <ToolGroup>
              <ToolButton title={`Deshacer (${mod}Z)`} disabled={!editor?.can().undo()} onClick={() => editor?.chain().focus().undo().run()}><Undo2 /></ToolButton>
              <ToolButton title={`Rehacer (${mod}Shift+Z)`} disabled={!editor?.can().redo()} onClick={() => editor?.chain().focus().redo().run()}><Redo2 /></ToolButton>
            </ToolGroup>
            <ToolGroup>
              <select className="st-select w-36" aria-label="Elemento" title="Elemento del párrafo (Tab cambia, Intro pasa al siguiente)" value={currentEl} onChange={(e) => setEl(e.target.value as BlockType)}>
                {SCRIPT_ELEMENTS.filter((x) => availableIn(doc?.format, x.type)).map((x) => <option key={x.type} value={x.type}>{x.label}</option>)}
              </select>
              {keyElements(doc?.format).slice(0, 6).map((t) => (
                <ToolButton key={t} active={currentEl === t} title={`${elementLabel(t)} (${mod}Alt+${keyElements(doc?.format).indexOf(t) + 1})`} onMouseDown={(e) => e.preventDefault()} onClick={() => setEl(t)}>{elementLabel(t)}</ToolButton>
              ))}
            </ToolGroup>
            <span className="flex-1" />
            <ToolButton active={ui.write.sceneNumbers} title="Números de escena" onClick={() => setWrite({ sceneNumbers: !ui.write.sceneNumbers })}><Hash /></ToolButton>
            <ToolButton active={ui.write.navigator} title="Navegador de escenas" onClick={() => setWrite({ navigator: !ui.write.navigator })}><ListTree /></ToolButton>
            <ToolButton active={ui.write.inspector} title="Inspector" onClick={() => setWrite({ inspector: !ui.write.inspector })}><PanelRight /></ToolButton>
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
      <PromptDialog open={naming} title="Guardar versión" label="Nombre de la versión" initial={`Borrador ${(doc?.history.length ?? 0) + 1}`} confirm="Guardar" onClose={() => setNaming(false)} onSubmit={(n) => { createSnapshot(n); toast.success("Versión guardada"); }} />
    </AppFrame>
  );
}

function GuionStatus({ doc, pages, el, zoom, setZoom }: { doc: ScreenplayDocument; pages: number; el: BlockType | null; zoom: number; setZoom: (z: number) => void }) {
  const scenes = useScenes();
  const rev = doc.revisions.find((r) => r.id === doc.activeRevisionId);
  const today = doc.activity.find((a) => a.date === new Date().toISOString().slice(0, 10))?.pages ?? 0;
  return (
    <StatusBar right={<>{el && <span>Tab cambia de elemento · Intro pasa al siguiente</span>}<ZoomControl value={zoom} onChange={setZoom} min={60} max={160} /></>}>
      <strong>{pages} {pages === 1 ? "página" : "páginas"}</strong>
      <span>{scenes.length} escenas</span>
      <span>≈ {pages} min</span>
      {el && <span>Elemento: <strong>{elementLabel(el)}</strong></span>}
      {rev && <span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-full border" style={{ background: rev.color }} />Revisión {rev.name}{doc.pagesLocked ? " · páginas bloqueadas" : ""}</span>}
      <span title="Páginas escritas hoy frente a la meta diaria">Hoy {today}/{doc.dailyGoal} pág.</span>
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
    { id: "dialogue", label: "Solo diálogos", test: el(["dialogue", "parenthetical"]) },
    { id: "action", label: "Solo acción", test: el(["action"]) },
    { id: "sceneHeading", label: "Solo encabezados", test: el(["sceneHeading"]) },
    { id: "character", label: "Solo nombres de personaje", test: el(["character"]) },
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
  for (const name of [...names].sort()) scopes.push({ id: `who:${name}`, label: `Diálogos de ${name}`, test: (n) => owner.get(n.attrs.id) === name });
  return scopes;
}

function useMenus(a: MenuArgs): MenuDef[] {
  const theme = useTheme();
  const spell = useSpellMenuItems(a.openDictionary);
  const d = a.doc;
  const w = a.ui.write;
  return [
    { title: "Archivo", items: [
      { label: "Nuevo guion", run: () => a.newDoc() },
      { sub: "Nuevo desde plantilla", items: TEMPLATES.map((t) => ({ label: t.name, run: () => a.newDoc(t.id) })) },
      { label: "Mis guiones…", run: a.openLibrary },
      { label: "Colaborar…", run: a.openCollab },
      "-",
      { label: "Abrir o importar (Atelier, Fountain, Final Draft, texto)…", run: a.importDoc },
      { label: "Guardar versión…", run: a.saveVersion },
      { sub: "Exportar", items: [
        { label: "PDF", run: () => d && void exportScreenplayPDF(d) },
        { label: "PDF sin portada", run: () => d && void exportScreenplayPDF(d, { titlePage: false }) },
        { label: "PDF de páginas cambiadas", run: () => d && void exportScreenplayPDF(d, { changedOnly: true }) },
        { label: "PDF con páginas revisadas en color", run: () => d && void exportScreenplayPDF(d, { tint: true }) },
        "-",
        { label: "Fountain (.fountain)", run: () => d && exportFountain(d) },
        { label: "Final Draft (.fdx)", run: () => d && exportFDX(d) },
        { label: "Word (.docx)", run: () => d && void exportScriptDocx(d) },
        "-",
        { label: "Documento de Atelier (.atelier)", run: () => d && downloadAtelier(guionToAtelier(d)) },
      ] },
      { label: "Enviar a Folio", run: a.sendToFolio, disabled: !d },
    ] },
    { title: "Edición", items: [
      { label: "Deshacer", sc: `${mod}Z`, run: () => a.editor?.chain().focus().undo().run(), disabled: !a.editor?.can().undo() },
      { label: "Rehacer", sc: `${mod}Shift+Z`, run: () => a.editor?.chain().focus().redo().run(), disabled: !a.editor?.can().redo() },
      "-",
      { label: "Seleccionar todo", sc: `${mod}A`, run: () => a.editor?.chain().focus().selectAll().run() },
      { label: "Buscar y reemplazar…", sc: `${mod}F`, run: a.openFind, disabled: !d },
      { label: "Renombrar personaje…", run: () => a.go("plan", "characters") },
    ] },
    { title: "Elemento", items: [
      ...SCRIPT_ELEMENTS.filter((e) => availableIn(d?.format, e.type)).map((e) => ({ label: e.label, checked: a.currentEl === e.type, sc: keyElements(d?.format).includes(e.type) ? `${mod}Alt+${keyElements(d?.format).indexOf(e.type) + 1}` : undefined, run: () => { a.go("write", "script"); setTimeout(() => a.setEl(e.type)); }, disabled: !a.editor })),
      "-",
      { label: "Diálogo simultáneo", sc: `${mod}Shift+D`, run: a.dual, disabled: !a.editor },
    ] },
    { title: "Formato", items: [
      ...([["film", "Cine (estándar)"], ["multicam", "Comedia multicámara"], ["theatre", "Teatro"], ["audio", "Audio o pódcast"], ["comic", "Cómic"]] as const).map(([f, label]) => ({ label, checked: d?.format === f, run: () => d && patchDoc({ format: f, ...(f === "comic" ? { blocks: renumberComic(d.blocks) } : {}) }), disabled: !d })),
      "-",
      { label: "Papel carta (EE. UU.)", checked: (d?.paper ?? "letter") === "letter", run: () => patchDoc({ paper: "letter" }), disabled: !d },
      { label: "Papel A4", checked: d?.paper === "a4", run: () => patchDoc({ paper: "a4" }), disabled: !d },
    ] },
    { title: "Ver", items: [
      { label: "Escribir", checked: a.ui.mode === "write", run: () => a.go("write") },
      { label: "Planificar", checked: a.ui.mode === "plan", run: () => a.go("plan") },
      { label: "Producir", checked: a.ui.mode === "produce", run: () => a.go("produce") },
      "-",
      { label: "Navegador de escenas", checked: w.navigator, run: () => a.setWrite({ navigator: !w.navigator }) },
      { label: "Inspector", checked: w.inspector, run: () => a.setWrite({ inspector: !w.inspector }) },
      { label: "Modo concentración", sc: `${mod}Mayús+F`, checked: a.focus, run: () => a.setFocus(!a.focus) },
      { label: "Números de escena", checked: w.sceneNumbers, run: () => a.setWrite({ sceneNumbers: !w.sceneNumbers }) },
      { sub: "Zoom", items: [75, 100, 125, 150].map((z) => ({ label: `${z} %`, checked: w.zoom === z, run: () => a.setWrite({ zoom: z }) })) },
      themeMenu(theme.pref, theme.darkPaper),
    ] },
    { title: "Revisión", items: [
      { label: "Nuevo comentario", sc: `${mod}Alt+M`, run: a.comment, disabled: !a.editor || a.editor.state.selection.empty, why: "Selecciona texto del guion" },
      { label: "Comentarios", run: () => { a.go("write", "script"); a.setWrite({ inspector: true, tab: "comments" }); } },
      "-",
      { label: "Panel de revisión", run: () => { a.go("write", "script"); a.setWrite({ inspector: true, tab: "revision" }); } },
      { label: "Versiones", run: () => { a.go("write", "script"); a.setWrite({ inspector: true, tab: "versions" }); } },
      "-",
      { label: "Bloquear páginas", checked: d?.pagesLocked, run: () => d && patchDoc(d.pagesLocked ? { pagesLocked: false } : { pagesLocked: true, lockedPageBaseline: structuredClone(d.blocks) }) },
      { label: "Bloquear numeración de escenas", checked: d?.sceneNumbersLocked, run: () => d && patchDoc(d.sceneNumbersLocked ? { sceneNumbersLocked: false } : { sceneNumbersLocked: true, lockedSceneBaseline: structuredClone(d.blocks) }) },
    ] },
    { title: "Herramientas", items: [
      ...spell,
      "-",
      { label: "Lectura en voz alta", run: () => { a.go("write", "script"); a.setWrite({ inspector: true, tab: "voice" }); } },
      { label: "Estadísticas y meta diaria", run: () => a.go("plan", "stats") },
      { label: "Informes", run: () => a.go("produce", "reports") },
    ] },
  ];
}
