import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast, Toaster } from "sonner";
import {
  AlignCenter, AlignLeft, AlignRight, BarChart3, Bold, ChevronDown, Download, Image as ImageIcon, Italic, List, ListOrdered, Minus, MonitorPlay, PanelBottom, Play, Plus, Redo2, Shapes, Strikethrough, Table2, Type, Underline, Undo2,
  PanelRight, Link as LinkIcon, Paintbrush, Film, LayoutTemplate, PenLine, Smile, MessageSquareText } from "lucide-react";
import { ActionButton, AppFrame, AppHeader, StatusBar, ToolButton, ToolGroup, Toolbar, ZoomControl, type SaveState } from "@/suite/shell/AppShell";
import { Library } from "@/suite/shell/Library";
import { mod, type MenuDef } from "@/suite/shell/menu";
import { clearMenuParam, menuRequested, onRegistryChange, takeDocParam, takeInbox, type SuiteEntry } from "@/suite/storage/registry";
import { downloadAtelier, isAtelierName, readAtelierFile } from "@/suite/storage/atelier";
import { download, fileSlug } from "@/suite/sheets";
import { tt } from "@/suite/i18n";
import { forgetRoom, newRoomId, rememberRoom, roomDoc, takeRoomParam } from "@/suite/collab/session";
import { useCollabSession, useCollabStatus } from "@/suite/collab/useCollab";
import { CollabBadge, CollabDialog } from "@/suite/collab/CollabDialog";
import { LAYOUTS, MAIN_MASTER, SW, getMaster, putMaster, slideFromMaster, syncPlaceholders, THEMES, frameOf, themeOf, cloneEls, cloneSlide, color, elId, newSlide, plain, slideTitle, type ChartEl, type Deck, type El, type LayoutId, type MediaEl, type Slide, type TableEl, type TextStyle, type ThemeId } from "./lib/model";
import { SHAPES, fitPoints, union } from "./lib/geom";
import { IconPicker } from "./components/IconPicker";
import { ReviewPanel, makeVersion, snapshot, type ReviewTab } from "./components/Review";
import { FindPanel } from "./components/FindPanel";
import { expandGroups } from "./lib/model";
import { fromAtelier, newDeck, saveDeck, store, toAtelier } from "./lib/store";
import { TEMPLATES } from "./lib/templates";
import { renderSlide } from "./lib/raster";
import { exportPptx, importPptx } from "./lib/pptx";
import { othersOn, startClaraCollab, type ClaraCollab } from "./lib/collab";
import { Canvas } from "./components/Canvas";
import { ColorField, Inspector, Thumbs, type InspectorTab } from "./components/Panels";
import { Audience, Show } from "./components/Show";
import { SlideStage } from "./components/SlideView";
import { fontChoices, missingFonts, registerFonts } from "./lib/fonts";
import { shapePath } from "./lib/geom";
import { LinkPicker } from "./components/LinkPicker";
import { NarrationDialog, VideoDialog } from "./components/Recording";
import { exportPdf } from "./lib/export";
import { MineDialog, type MineTab } from "./components/Mine";
import { addMyImage, myTemplates, onMineChange, type MyTemplate } from "./lib/mine";
import { refreshDeck } from "./lib/links";
import "./clara.css";

const ACCEPT = ".pptx,.gremio,.atelier";
const SIZES = [16, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 88, 100, 120, 160, 200];
type Ctx = { x: number; y: number; items: ({ label: string; run: () => void; sc?: string; danger?: boolean } | "-")[] };
const CLIP_MARK = "gremio-clara-elements:";

/** Reduce una imagen grande antes de guardarla dentro de la presentación. */
async function readImage(file: File): Promise<{ src: string; w: number; h: number }> {
  const url = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(tt("No se pudo leer la imagen."))); i.src = url; });
  const max = 2400;
  if (file.type === "image/svg+xml" || (img.width <= max && img.height <= max && file.size < 1.5e6)) return { src: url, w: img.width || 800, h: img.height || 600 };
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
  cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height);
  const png = file.type === "image/png" || file.type === "image/gif";
  return { src: cv.toDataURL(png ? "image/png" : "image/jpeg", 0.88), w: cv.width, h: cv.height };
}

/** Lee un vídeo o un audio: data URL, medidas y un fotograma para la portada. */
const MAX_MEDIA = 80 * 1024 * 1024;
async function readMedia(file: File): Promise<{ src: string; w: number; h: number; poster?: string }> {
  if (file.size > MAX_MEDIA) throw new Error(tt("El archivo pesa más de 80 MB. Redúcelo antes de insertarlo."));
  const src = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
  if (!file.type.startsWith("video/")) return { src, w: 220, h: 220 };
  const v = document.createElement("video");
  v.muted = true; v.preload = "auto"; v.src = src;
  await new Promise<void>((res, rej) => { v.onloadeddata = () => res(); v.onerror = () => rej(new Error(tt("No se pudo leer el vídeo."))); });
  const w = v.videoWidth || 1280, h = v.videoHeight || 720;
  try {
    v.currentTime = Math.min(1, (v.duration || 2) / 10);
    await new Promise<void>((res) => { v.onseeked = () => res(); setTimeout(res, 1500); });
    const k = Math.min(1, 1280 / w), cv = document.createElement("canvas");
    cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    cv.getContext("2d")!.drawImage(v, 0, 0, cv.width, cv.height);
    return { src, w, h, poster: cv.toDataURL("image/jpeg", 0.82) };
  } catch { return { src, w, h }; }
}

function Popover({ icon, label, children, wide }: { icon: React.ReactNode; label: string; children: (close: () => void) => React.ReactNode; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);
  return (
    <div className="cl-popwrap" ref={ref}>
      <ToolButton title={label} aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((o) => !o)}>{icon}<ChevronDown size={11} className="cl-caret" /></ToolButton>
      {open && <div className={`cl-pop cl-menu-pop${wide ? " is-wide" : ""}`} role="menu" aria-label={label}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

/** Enlace: sobre el texto seleccionado (al editar) o sobre el elemento entero. */
function LinkPopover({ deck, disabled, current, onOpen, onApply }: { deck: Deck; disabled: boolean; current?: string; onOpen: () => void; onApply: (url: string | undefined) => void }) {
  const [url, setUrl] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);
  const apply = (v: string | undefined) => { onApply(v); setOpen(false); };
  const web = (v: string) => (/^(https?:|mailto:|#)/i.test(v) ? v : /@/.test(v) && !/\//.test(v) ? `mailto:${v}` : `https://${v}`);
  return (
    <div className="cl-popwrap" ref={ref}>
      <ToolButton title={tt("Enlace")} disabled={disabled} active={!!current} onMouseDown={(e) => { e.preventDefault(); onOpen(); }} onClick={() => { setUrl(current && !current.startsWith("#") ? current : ""); setOpen((o) => !o); }}><LinkIcon /></ToolButton>
      {open && (
        <div className="cl-pop cl-link-pop" role="dialog" aria-label={tt("Enlace")}>
          <label className="cl-field"><span>{tt("Dirección web o correo")}</span>
            <input className="st-input" autoFocus value={url} placeholder="https://" onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && url.trim()) apply(web(url.trim())); }} />
          </label>
          <label className="cl-field"><span>{tt("O ir a una diapositiva")}</span>
            <select className="st-select" value="" onChange={(e) => e.target.value && apply(`#slide:${e.target.value}`)}>
              <option value="">—</option>
              {deck.slides.map((s, i) => <option key={s.id} value={s.id}>{`${i + 1}. ${slideTitle(s) || tt("Diapositiva {0}", i + 1)}`}</option>)}
            </select>
          </label>
          <div className="cl-row">
            <button type="button" className="st-action is-primary" disabled={!url.trim()} onClick={() => apply(web(url.trim()))}>{tt("Aplicar")}</button>
            <button type="button" className="st-action" onClick={() => apply(undefined)}>{tt("Quitar enlace")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ClaraApp() {
  if (new URLSearchParams(location.search).has("audience")) return <Audience />;
  return <ClaraEditor />;
}

function ClaraEditor() {
  const [items, setItems] = useState<SuiteEntry[]>([]);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [view, setView] = useState<"editor" | "library">(() => (menuRequested() ? "library" : "editor"));
  useEffect(clearMenuParam, []);
  const [cur, setCur] = useState(0);
  const [sel, setSel] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [tab, setTab] = useState<InspectorTab>("slide");
  const [zoom, setZoom] = useState(100);
  const [notesOpen, setNotesOpen] = useState(true);
  const [inspOpen, setInspOpen] = useState(() => typeof window === "undefined" || window.innerWidth > 820);
  const [findOpen, setFindOpen] = useState(false);
  const [sorter, setSorter] = useState(false);
  const [grid, setGrid] = useState(() => localStorage.getItem("clara-grid") === "1");
  const [snapGrid, setSnapGrid] = useState(() => localStorage.getItem("clara-snap") === "1");
  useEffect(() => { localStorage.setItem("clara-grid", grid ? "1" : "0"); localStorage.setItem("clara-snap", snapGrid ? "1" : "0"); }, [grid, snapGrid]);
  const [painter, setPainter] = useState<El | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [review, setReview] = useState<ReviewTab | null>(null);
  const [iconsOpen, setIconsOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const [mineOpen, setMineOpen] = useState<MineTab | null>(null);
  const [mineTpl, setMineTpl] = useState<MyTemplate[]>([]);
  useEffect(() => { const load = () => void myTemplates().then(setMineTpl); load(); return onMineChange(load); }, []);
  const [narrOpen, setNarrOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState<"cajal" | "vector" | "guion" | null>(null);
  const [masterMode, setMasterMode] = useState<string | false>(false);
  const masterRef = useRef<string | false>(false);
  masterRef.current = masterMode;
  const mediaRef = useRef<HTMLInputElement>(null);
  const [save, setSave] = useState<SaveState>("saved");
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [show, setShow] = useState<null | { start: number; presenter: boolean; rehearse?: boolean }>(null);
  const [printing, setPrinting] = useState<null | "slides" | "notes">(null);
  const [collabOpen, setCollabOpen] = useState(false);
  const [area, setArea] = useState<"canvas" | "thumbs">("canvas");
  const [box, setBox] = useState({ w: 900, h: 600 });
  const hist = useRef<{ past: Deck[]; future: Deck[] }>({ past: [], future: [] });
  const deckRef = useRef<Deck | null>(null);
  deckRef.current = deck;
  const curRef = useRef(0);
  curRef.current = cur;
  const clip = useRef<El[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const saveTimer = useRef(0);
  const notesFirst = useRef(true);

  const theme = deck ? themeOf(deck) : THEMES.gremio;
  const ci = deck ? Math.min(cur, deck.slides.length - 1) : 0;
  const frame = useMemo(() => frameOf(deck), [deck]);
  const masterSlide = useMemo<Slide | null>(() => { if (!deck || !masterMode) return null; const m = getMaster(deck, masterMode); return { id: "master", layout: "blank", els: m.els, bg: m.bg, notes: "" }; }, [deck, masterMode]);
  const slide = masterMode ? masterSlide : deck?.slides[ci] ?? null;
  // Fuentes propias de la presentación
  const [, setFontTick] = useState(0);
  useEffect(() => { if (deck?.fonts?.length) void registerFonts(deck.fonts).then(() => setFontTick((n) => n + 1)); }, [deck?.fonts]);
  const selected = useMemo(() => slide?.els.filter((e) => sel.includes(e.id)) ?? [], [slide, sel]);
  const fit = Math.max(0.1, Math.min((box.w - 48) / frame.w, (box.h - 48) / frame.h));
  const scale = fit * (zoom / 100);

  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) setBox({ w: r.width, h: r.height }); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [view, deck?.id, notesOpen, inspOpen, !!show]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ───────────── Archivos ───────────── */

  const refresh = useCallback(() => { void store.list().then(setItems); }, []);
  useEffect(() => { refresh(); return onRegistryChange(refresh); }, [refresh]);
  // Vínculos vivos: al guardar el original en Cajal, Gaudí o Lope (también en otra pestaña)
  const linking = useRef(false);
  const syncLinks = useCallback(() => {
    const d = deckRef.current;
    if (!d || linking.current || !d.slides.some((s) => s.els.some((e) => e.kind === "embed" || (e.kind === "chart" && e.source)))) return;
    linking.current = true;
    void refreshDeck(d).then((next) => {
      linking.current = false;
      const cur = deckRef.current;
      if (!next || !cur || cur.id !== d.id) return;
      // Solo se copian los elementos vinculados, por si hubo cambios mientras tanto
      const byId = new Map(next.slides.flatMap((s) => s.els).map((e) => [e.id, e] as const));
      commit({ ...cur, slides: cur.slides.map((s) => ({ ...s, els: s.els.map((e) => ((e.kind === "embed" || (e.kind === "chart" && e.source)) && byId.get(e.id)) || e) })) }, false);
    }, () => { linking.current = false; });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onRegistryChange(syncLinks), [syncLinks]);
  useEffect(() => { syncLinks(); }, [deck?.id, syncLinks]);

  const open = useCallback((d: Deck) => {
    hist.current = { past: [], future: [] };
    setDeck(d); setCur(0); setSel([]); setEditing(null); setView("editor"); setTab("slide");
  }, []);

  useEffect(() => {
    void (async () => {
      const wanted = takeDocParam();
      const invite = takeRoomParam();
      if (invite) {
        const known = roomDoc("diapositivas", invite.room);
        const doc = known ? await store.get(known) : null;
        if (doc) { open(doc); return; }
        const d = { ...newDeck(tt("Presentación compartida"), [newSlide("title")]), collab: { room: invite.room, ...(invite.server ? { server: invite.server } : {}), host: false } };
        await saveDeck(d);
        rememberRoom("diapositivas", invite.room, d.id);
        open(d);
        toast.success(tt("Te has unido a la presentación compartida"));
        return;
      }
      const inbox = await takeInbox("diapositivas");
      if (inbox) { try { const d = fromAtelier(inbox); await saveDeck(d); open(d); return; } catch (e) { toast.error((e as Error).message); } }
      const list = await store.list();
      const id = wanted ?? list[0]?.id;
      const doc = id ? await store.get(id) : null;
      if (doc) { setDeck(doc); }
      else if (!wanted) setView("library");
    })();
  }, [open]);

  const persist = useCallback((d: Deck) => {
    setSave("saving");
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveDeck(d).then(() => setSave("saved"), (e) => { setSave("error"); toast.error(`${tt("Error al guardar:")} ${(e as Error).message}`); });
    }, 800);
  }, []);

  const commit = useCallback((next: Deck, history = true) => {
    const prev = deckRef.current;
    if (prev && history) { hist.current.past.push(prev); if (hist.current.past.length > 150) hist.current.past.shift(); hist.current.future = []; }
    let synced = syncPlaceholders(next);
    // Versión automática cada 30 minutos de trabajo (se guardan las 10 últimas)
    const vs = synced.versions ?? [];
    const lastV = vs[vs.length - 1];
    if (history && (!lastV || Date.now() - new Date(lastV.date).getTime() > 30 * 60_000) && prev && (!lastV || lastV.data !== snapshot(prev))) {
      const autos = [...vs, makeVersion(prev, tt("Automática"), true)];
      const keepIds = new Set(autos.filter((v) => v.auto).slice(-10).map((v) => v.id));
      synced = { ...synced, versions: autos.filter((v) => !v.auto || keepIds.has(v.id)) };
    }
    const live = synced.sections?.filter((x) => synced.slides.some((s) => s.id === x.start));
    const stamped = { ...synced, ...(synced.sections ? { sections: live?.length ? live : undefined } : {}), updatedAt: new Date().toISOString() };
    deckRef.current = stamped;
    setDeck(stamped);
    persist(stamped);
  }, [persist]);

  const editSlideAt = useCallback((i: number, f: (s: Slide) => Slide, history = true) => {
    const d = deckRef.current;
    if (!d || !d.slides[i]) return;
    commit({ ...d, slides: d.slides.map((s, j) => (j === i ? f(s) : s)) }, history);
  }, [commit]);
  const editSlide = useCallback((f: (s: Slide) => Slide, history = true) => {
    const d = deckRef.current;
    if (masterRef.current && d) {
      // Editando el patrón: la «diapositiva» es el patrón
      const id = masterRef.current;
      const cur = getMaster(d, id);
      const m = f({ id: "master", layout: "blank", els: cur.els, bg: cur.bg, notes: "" });
      if (id === MAIN_MASTER) commit({ ...d, master: m.els.length || m.bg ? { els: m.els, ...(m.bg ? { bg: m.bg } : {}) } : undefined }, history);
      else commit(putMaster(d, id, { els: m.els, bg: m.bg }), history);
      return;
    }
    editSlideAt(Math.min(curRef.current, (deckRef.current?.slides.length ?? 1) - 1), f, history);
  }, [editSlideAt, commit]);
  const editDeck = useCallback((f: (d: Deck) => Deck, history = true) => { const d = deckRef.current; if (d) commit(f(d), history); }, [commit]);
  const editEls = useCallback((f: (els: El[]) => El[], history = true) => editSlide((s) => ({ ...s, els: f(s.els) }), history), [editSlide]);
  const editSel = useCallback((f: (e: El) => El) => editEls((els) => els.map((e) => (sel.includes(e.id) ? f(e) : e))), [editEls, sel]);

  const undo = () => { const prev = hist.current.past.pop(); const d = deckRef.current; if (!prev || !d) return; hist.current.future.push(d); setDeck(prev); persist(prev); setEditing(null); setSel((s) => s.filter((id) => prev.slides[ci]?.els.some((e) => e.id === id))); };
  const redo = () => { const next = hist.current.future.pop(); const d = deckRef.current; if (!next || !d) return; hist.current.past.push(d); setDeck(next); persist(next); setEditing(null); };

  /* ───────────── Colaboración ───────────── */

  const openRoom = useCollabSession(deck?.collab?.room, deck?.collab?.server ?? "");
  const collabStatus = useCollabStatus(openRoom);
  const collab = useRef<ClaraCollab | null>(null);
  useEffect(() => {
    if (!openRoom) return;
    const c = startClaraCollab(openRoom, !!deckRef.current?.collab?.host, () => deckRef.current, (d) => { deckRef.current = d; setDeck(d); persist(d); });
    collab.current = c;
    return () => { c.destroy(); collab.current = null; };
  }, [openRoom, persist]);
  useEffect(() => { if (deck && !editing) collab.current?.push(deck); }, [deck, editing]);
  useEffect(() => { if (slide && openRoom) collab.current?.select(slide.id, sel); }, [slide?.id, sel, openRoom]); // eslint-disable-line react-hooks/exhaustive-deps
  const others = useMemo(() => (slide ? othersOn(openRoom, slide.id) : []), [openRoom, slide, collabStatus]); // eslint-disable-line react-hooks/exhaustive-deps
  const shareDeck = (server: string) => {
    if (!deck) return;
    const room = newRoomId();
    commit({ ...deck, collab: { room, ...(server ? { server } : {}), host: true } }, false);
    rememberRoom("diapositivas", room, deck.id);
  };
  const stopSharing = () => {
    const room = deck?.collab?.room;
    if (!deck || !room) return;
    const { collab: _c, ...rest } = deck;
    void _c;
    commit(rest as Deck, false);
    rememberRoom("diapositivas", room, null);
    void forgetRoom(room);
    setCollabOpen(false);
  };

  /* ───────────── Crear, abrir y exportar ───────────── */

  const create = async (templateId?: string) => {
    const mine = templateId?.startsWith("mine:") ? mineTpl.find((x) => `mine:${x.id}` === templateId) : undefined;
    if (mine) {
      const m = JSON.parse(JSON.stringify(mine.data)) as MyTemplate["data"];
      const base = newDeck(mine.name, m.slides.map(cloneSlide), m.theme, m.custom);
      const d: Deck = { ...base, ...(m.footer ? { footer: m.footer } : {}), ...(m.size ? { size: m.size } : {}), ...(m.dims ? { dims: m.dims } : {}), ...(m.master ? { master: m.master } : {}), ...(m.masters ? { masters: m.masters } : {}), ...(m.fonts ? { fonts: m.fonts } : {}) };
      await registerFonts(d.fonts);
      await saveDeck(d);
      open(d);
      return;
    }
    const t = TEMPLATES.find((x) => x.id === templateId) ?? TEMPLATES[0];
    const d = newDeck(t.title, t.build(), t.theme);
    await saveDeck(d);
    open(d);
  };

  const importFile = async (file: File) => {
    try {
      let d: Deck;
      const base = file.name.replace(/\.[^.]+$/, "");
      if (/\.pptx$/i.test(file.name)) { const p = await importPptx(await file.arrayBuffer(), base); d = { ...newDeck(p.title, p.slides, p.theme, p.custom), ...(p.loop ? { loop: true } : {}), ...(p.footer ? { footer: p.footer } : {}), ...(p.size ? { size: p.size } : {}), ...(p.dims ? { dims: p.dims } : {}), ...(p.master ? { master: p.master } : {}), ...(p.masters ? { masters: p.masters } : {}), ...(p.fonts ? { fonts: p.fonts } : {}) }; }
      else if (isAtelierName(file.name)) {
        const f = await readAtelierFile(file);
        if (f.kind !== "diapositivas") throw new Error(tt("Este archivo es de otra app de Gremio."));
        d = fromAtelier(f);
        if (await store.exists(d.id)) d = { ...d, id: newDeck("", []).id };
      } else throw new Error(tt("Formato no admitido."));
      await saveDeck(d);
      open(d);
      toast.success(tt("Abierto «{0}»", file.name));
      await registerFonts(d.fonts);
      const missing = missingFonts(d);
      if (missing.length) toast.warning(tt("Faltan fuentes: {0}. Súbelas en Diapositiva › Fuentes propias para que se vean igual.", missing.join(", ")), { duration: 12000 });
    } catch (e) {
      toast.error(`${tt("No se pudo abrir el archivo:")} ${(e as Error).message}`);
    }
  };

  const exportAs = async (type: "pptx" | "gremio" | "png" | "pdf") => {
    if (!deck || !slide) return;
    const name = fileSlug(deck.title || "presentacion");
    try {
      if (type === "pptx") { const id = toast.loading(tt("Preparando el PowerPoint…")); download(await exportPptx(deck), `${name}.pptx`); toast.dismiss(id); }
      else if (type === "gremio") downloadAtelier(toAtelier(deck));
      else if (type === "pdf") {
        const id = toast.loading(tt("Preparando el PDF…"));
        try { download(await exportPdf(deck, (a, b) => toast.loading(tt("Preparando el PDF… {0} de {1}", a, b), { id })), `${name}.pdf`); } finally { toast.dismiss(id); }
      }
      else { const cv = await renderSlide(slide, theme, frame.w, deck.footer ? { f: deck.footer, n: ci + 1 } : undefined, masterMode ? { ...frame, master: undefined, masters: undefined } : frame); cv.toBlob((b) => b && download(b, `${name}-${ci + 1}.png`), "image/png"); }
    } catch (e) { toast.error(`${tt("No se pudo exportar:")} ${(e as Error).message}`); }
  };

  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener("afterprint", done);
    const t = window.setTimeout(() => window.print(), 300);
    return () => { window.clearTimeout(t); window.removeEventListener("afterprint", done); };
  }, [printing]);

  /* ───────────── Diapositivas ───────────── */

  const go = (i: number) => { if (!deck) return; setCur(Math.max(0, Math.min(deck.slides.length - 1, i))); setSel([]); setEditing(null); };
  const addSlide = (layout?: LayoutId) => {
    if (!deck) return;
    const l = layout ?? (slide?.layout === "title" || slide?.layout === "section" ? "content" : slide?.layout && slide.layout !== "blank" ? slide.layout : "content");
    const s = newSlide(l, undefined, frame);
    setMasterMode(false);
    commit({ ...deck, slides: [...deck.slides.slice(0, ci + 1), s, ...deck.slides.slice(ci + 1)] });
    setCur(ci + 1); setSel([]); setEditing(null);
  };
  const masterList = deck ? [{ id: MAIN_MASTER, name: tt("Patrón principal"), m: getMaster(deck, MAIN_MASTER) }, ...(deck.masters ?? []).map((m) => ({ id: m.id, name: m.name, m }))].filter((x) => x.m.els.some((e) => e.ph)) : [];
  const addFromMaster = (id: string) => {
    if (!deck) return;
    const s = slideFromMaster(id, getMaster(deck, id));
    setMasterMode(false);
    commit({ ...deck, slides: [...deck.slides.slice(0, ci + 1), s, ...deck.slides.slice(ci + 1)] });
    setCur(ci + 1); setSel([]); setEditing(null);
  };
  const dupSlide = (i = ci) => { if (!deck) return; commit({ ...deck, slides: [...deck.slides.slice(0, i + 1), cloneSlide(deck.slides[i]), ...deck.slides.slice(i + 1)] }); setCur(i + 1); setSel([]); setEditing(null); };
  const delSlide = (i = ci) => {
    if (!deck) return;
    if (deck.slides.length === 1) { commit({ ...deck, slides: [newSlide("blank", undefined, frame)] }); return; }
    commit({ ...deck, slides: deck.slides.filter((_, j) => j !== i) });
    setCur(Math.max(0, Math.min(i, deck.slides.length - 2))); setSel([]); setEditing(null);
  };
  const moveSlide = (from: number, to: number) => {
    if (!deck || to < 0 || to >= deck.slides.length || from === to) return;
    const s = [...deck.slides];
    const [m] = s.splice(from, 1);
    s.splice(to, 0, m);
    commit({ ...deck, slides: s });
    setCur(to);
  };

  /* ───────────── Elementos ───────────── */

  const insert = (raw: El, edit = false) => {
    // En diapositivas que no son 16:9, lo que no cabe se encoge y se centra
    let el = raw;
    if (el.x + el.w > frame.w || el.y + el.h > frame.h) {
      const k = Math.min(1, (frame.w * 0.8) / el.w, (frame.h * 0.8) / Math.max(1, el.h));
      const w = Math.round(el.w * k), h = Math.round(el.h * k);
      el = { ...el, w, h, x: Math.round((frame.w - w) / 2), y: Math.round((frame.h - h) / 2) };
    }
    editEls((els) => [...els, el]);
    setSel([el.id]); setTab("format"); setArea("canvas");
    if (edit) requestAnimationFrame(() => setEditing(el.id));
  };
  const addText = () => insert({ id: elId(), kind: "text", x: 560, y: 470, w: 800, h: 120, html: "<p></p>", style: { font: "@body", size: 44, color: "@ink" } }, true);
  const addShape = (shape: (typeof SHAPES)[number]["id"]) => insert({ id: elId(), kind: "shape", shape, x: 760, y: 340, w: shape === "arrow" || shape === "pill" ? 520 : 400, h: shape === "arrow" || shape === "pill" ? 220 : 400, fill: "@a1", flip: shape === "quarter" ? 0 : undefined });
  const addLinked = (o: Parameters<Parameters<typeof LinkPicker>[0]["onPick"]>[0]) => {
    if (o.kind === "chart") { insert({ ...o, id: elId(), x: 360, y: 280, w: 1200, h: 640 } as ChartEl); return; }
    const { ratio, ...rest } = o;
    const maxW = frame.w * 0.7, maxH = frame.h * 0.8;
    let w = maxW, h = w / ratio;
    if (h > maxH) { h = maxH; w = h * ratio; }
    insert({ ...rest, id: elId(), x: Math.round((frame.w - w) / 2), y: Math.round((frame.h - h) / 2), w: Math.round(w), h: Math.round(h) } as El);
  };
  const addIcon = (icon: string, name: string) => insert({ id: elId(), kind: "shape", shape: "rect", x: 860, y: 440, w: 200, h: 200, fill: "@a1", strokeW: 2, icon, name } as El);
  const addFree = (raw: { x: number; y: number }[]) => {
    setDrawing(false);
    const b0 = fitPoints(raw).box;
    const first = raw[0], last = raw[raw.length - 1];
    const closed = raw.length > 2 && Math.hypot(first.x - last.x, first.y - last.y) < Math.max(40, Math.max(b0.w, b0.h) * 0.12);
    const abs = closed ? raw.slice(0, -1) : raw;
    if (abs.length < 2) return;
    const { box, pts } = fitPoints(abs);
    insert({ id: elId(), kind: "shape", shape: "rect", ...box, x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h), fill: closed ? "@a1" : "@none", stroke: closed ? undefined : "@ink", strokeW: closed ? 0 : 6, pts, closed: closed ? undefined : false, smooth: true } as El);
  };
  const addLine = (arrow = false) => insert({ id: elId(), kind: "line", x: 660, y: 540, w: 600, h: 0, stroke: "@ink", strokeW: 6, arrow: arrow || undefined });
  const addTable = () => insert({ id: elId(), kind: "table", x: 260, y: 330, w: 1400, h: 420, header: true, rows: [[tt("Columna 1"), tt("Columna 2"), tt("Columna 3")], ["", "", ""], ["", "", ""], ["", "", ""]] } as TableEl);
  const addChart = () => insert({ id: elId(), kind: "chart", chart: "bar", x: 360, y: 280, w: 1200, h: 640, labels: ["T1", "T2", "T3", "T4"], series: [{ name: tt("Serie 1"), values: [12, 19, 15, 24] }, { name: tt("Serie 2"), values: [8, 11, 14, 17] }] } as ChartEl);
  const addImage = async (file: File, at?: [number, number]) => {
    try {
      const img = await readImage(file);
      const k = Math.min(1, 1200 / img.w, 800 / img.h);
      const w = Math.round(img.w * k), h = Math.round(img.h * k);
      const [cx, cy] = at ?? [frame.w / 2, frame.h / 2];
      insert({ id: elId(), kind: "image", src: img.src, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h, fit: "cover", alt: file.name.replace(/\.[^.]+$/, "") });
      void addMyImage({ ...img, name: file.name.replace(/\.[^.]+$/, "") });
    } catch (e) { toast.error((e as Error).message); }
  };
  const addMedia = async (file: File, at?: [number, number]) => {
    const id = toast.loading(tt("Insertando «{0}»…", file.name));
    try {
      const m = await readMedia(file);
      const video = file.type.startsWith("video/");
      const k = video ? Math.min(1, 1200 / m.w, 680 / m.h) : 1;
      const w = Math.round(m.w * k), h = Math.round(m.h * k);
      // El audio va a una esquina para no tapar el contenido de la diapositiva
      const [cx, cy] = at ?? (video ? [frame.w / 2, frame.h / 2] : [frame.w - 80 - w / 2, frame.h - 80 - h / 2]);
      const el: MediaEl = { id: elId(), kind: "media", media: video ? "video" : "audio", src: m.src, mime: file.type || undefined, name: file.name, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h, ...(m.poster ? { poster: m.poster } : {}) };
      insert(el);
      toast.dismiss(id);
      if (file.size > 25 * 1024 * 1024) toast.warning(tt("Es un archivo grande: la presentación tardará más en guardarse y compartirse."));
    } catch (e) { toast.dismiss(id); toast.error((e as Error).message); }
  };
  const replaceImage = async (file: File) => {
    try { const img = await readImage(file); editSel((e) => (e.kind === "image" ? { ...e, src: img.src, h: Math.round(e.w * (img.h / img.w)) } : e)); } catch (e) { toast.error((e as Error).message); }
  };

  const remove = () => { if (!sel.length) return; editEls((els) => els.filter((e) => !sel.includes(e.id))); setSel([]); setEditing(null); };
  const duplicate = () => {
    if (!selected.length) return;
    const copies = cloneEls(selected).map((e) => ({ ...e, x: e.x + 30, y: e.y + 30 }));
    editEls((els) => [...els, ...copies]);
    setSel(copies.map((c) => c.id));
  };
  const copy = (cut = false) => {
    if (!selected.length) return;
    clip.current = structuredClone(selected);
    void navigator.clipboard?.writeText(CLIP_MARK + JSON.stringify(selected)).catch(() => {});
    if (cut) remove();
  };
  const pasteEls = (els: El[]) => {
    const copies = cloneEls(els).map((e) => {
      const off = slide?.els.some((o) => o.x === e.x && o.y === e.y) ? 30 : 0;
      return { ...e, x: e.x + off, y: e.y + off };
    });
    editEls((list) => [...list, ...copies]);
    setSel(copies.map((c) => c.id)); setTab("format");
    clip.current = copies;
  };
  const arrange = (op: "front" | "forward" | "backward" | "back") => editEls((els) => {
    const ids = new Set(sel);
    if (op === "front") return [...els.filter((e) => !ids.has(e.id)), ...els.filter((e) => ids.has(e.id))];
    if (op === "back") return [...els.filter((e) => ids.has(e.id)), ...els.filter((e) => !ids.has(e.id))];
    const a = [...els];
    if (op === "forward") { for (let i = a.length - 2; i >= 0; i--) if (ids.has(a[i].id) && !ids.has(a[i + 1].id)) [a[i], a[i + 1]] = [a[i + 1], a[i]]; }
    else for (let i = 1; i < a.length; i++) if (ids.has(a[i].id) && !ids.has(a[i - 1].id)) [a[i], a[i - 1]] = [a[i - 1], a[i]];
    return a;
  });
  const align = (op: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom" | "dh" | "dv") => {
    if (!selected.length) return;
    const b = selected.length === 1 ? { x: 0, y: 0, w: frame.w, h: frame.h } : union(selected);
    if (op === "dh" || op === "dv") {
      const h = op === "dh";
      const sorted = [...selected].sort((p, q) => (h ? p.x - q.x : p.y - q.y));
      const total = sorted.reduce((s, e) => s + (h ? e.w : e.h), 0);
      const gap = ((h ? b.w : b.h) - total) / (sorted.length - 1);
      let pos = h ? b.x : b.y;
      const place = new Map<string, number>();
      for (const e of sorted) { place.set(e.id, Math.round(pos)); pos += (h ? e.w : e.h) + gap; }
      editSel((e) => ({ ...e, [h ? "x" : "y"]: place.get(e.id)! }));
      return;
    }
    editSel((e) => {
      switch (op) {
        case "left": return { ...e, x: b.x };
        case "hcenter": return { ...e, x: Math.round(b.x + b.w / 2 - e.w / 2) };
        case "right": return { ...e, x: b.x + b.w - e.w };
        case "top": return { ...e, y: b.y };
        case "vcenter": return { ...e, y: Math.round(b.y + b.h / 2 - e.h / 2) };
        default: return { ...e, y: b.y + b.h - e.h };
      }
    });
  };

  const group = () => {
    if (sel.length < 2) return;
    const g = `g${elId()}`;
    // Los miembros quedan juntos en el orden de capas, a la altura del más alto
    editEls((els) => {
      const ids = new Set(sel);
      const top = Math.max(...els.map((e, i) => (ids.has(e.id) ? i : -1)));
      const members = els.filter((e) => ids.has(e.id)).map((e) => ({ ...e, group: g }));
      const rest = els.filter((e) => !ids.has(e.id));
      const at = els.slice(0, top + 1).filter((e) => !ids.has(e.id)).length;
      return [...rest.slice(0, at), ...members, ...rest.slice(at)];
    });
  };
  const ungroup = () => editSel((e) => (e.group ? { ...e, group: undefined } : e));

  /** Pincel de formato: copia el aspecto de un elemento a otro. */
  const paintOnto = (target: El, src: El): El => {
    const look: Partial<El> = { opacity: src.opacity, shadow: src.shadow };
    if ("style" in src && src.style && (target.kind === "text" || target.kind === "shape")) Object.assign(look, { style: { ...src.style } });
    if (src.kind === "shape" && target.kind === "shape") Object.assign(look, { fill: src.fill, stroke: src.stroke, strokeW: src.strokeW });
    if (src.kind === "text" && target.kind === "text") Object.assign(look, { fill: src.fill, pad: src.pad });
    if (src.kind === "line" && target.kind === "line") Object.assign(look, { stroke: src.stroke, strokeW: src.strokeW, dash: src.dash, arrow: src.arrow });
    if (src.kind === "image" && target.kind === "image") Object.assign(look, { radius: src.radius, gray: src.gray, bright: src.bright, contrast: src.contrast });
    if (src.kind === "table" && target.kind === "table") Object.assign(look, { accent: src.accent, size: src.size, header: src.header });
    return { ...target, ...look } as El;
  };
  const pickCanvas = (ids: string[]) => {
    if (painter && ids.length) {
      const targets = new Set(ids);
      editEls((els) => els.map((e) => (targets.has(e.id) && e.id !== painter.id ? paintOnto(e, painter) : e)));
      setPainter(null);
    }
    setSel(ids); setArea("canvas");
    if (ids.length) setTab((t) => (t === "slide" ? "format" : t)); else setTab((t) => (t === "format" ? "slide" : t));
  };

  /* ───────────── Formato de texto ───────────── */

  const textEls = selected.filter((e) => e.kind === "text" || (e.kind === "shape" && e.html));
  const curSt: TextStyle = (textEls[0] as { style?: TextStyle } | undefined)?.style ?? {};
  const setStyle = (f: (s: TextStyle) => TextStyle) => {
    const ids = editing ? [editing] : textEls.map((e) => e.id);
    if (!ids.length) return;
    editEls((els) => els.map((e) => (ids.includes(e.id) && (e.kind === "text" || e.kind === "shape") ? { ...e, style: f(e.style ?? {}) } as El : e)));
  };
  const exec = (cmd: string, value?: string) => { document.execCommand(cmd, false, value); editorRef.current?.focus(); };
  const inline = (cmd: "bold" | "italic" | "underline" | "strikeThrough", key: keyof TextStyle) => {
    if (editing) { exec(cmd); return; }
    if (key === "bold" || key === "italic") { const on = !curSt[key]; setStyle((s) => ({ ...s, [key]: on || undefined })); return; }
    const tag = cmd === "underline" ? "u" : "s";
    editEls((els) => els.map((e) => (textEls.some((t) => t.id === e.id) && "html" in e && e.html ? { ...e, html: new RegExp(`^<${tag}>`).test(e.html) ? e.html.replace(new RegExp(`</?${tag}>`, "g"), "") : e.html.replace(/<(p|li)([^>]*)>/g, `<$1$2><${tag}>`).replace(/<\/(p|li)>/g, `</${tag}></$1>`) } as El : e)));
  };
  const listToggle = (ordered: boolean) => {
    if (editing) { exec(ordered ? "insertOrderedList" : "insertUnorderedList"); return; }
    const tag = ordered ? "ol" : "ul";
    editEls((els) => els.map((e) => {
      if (!textEls.some((t) => t.id === e.id) || !("html" in e) || !e.html) return e;
      const isList = new RegExp(`<${tag}`).test(e.html);
      const html = isList ? e.html.replace(/<\/?(ul|ol)>/g, "").replace(/<li>/g, "<p>").replace(/<\/li>/g, "</p>")
        : `<${tag}>${e.html.replace(/<\/?(ul|ol)>/g, "").replace(/<(p|li)[^>]*>/g, "<li>").replace(/<\/(p|li)>/g, "</li>")}</${tag}>`;
      return { ...e, html } as El;
    }));
  };
  const textColor = (c: string | undefined) => {
    const s = window.getSelection();
    if (editing && s && !s.isCollapsed) { exec("foreColor", color(c, theme)); return; }
    setStyle((st) => ({ ...st, color: c }));
  };

  const savedRange = useRef<Range | null>(null);
  const saveRange = () => {
    const s = window.getSelection();
    savedRange.current = editing && s && s.rangeCount && editorRef.current?.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
  };
  const applyLink = (url: string | undefined) => {
    const r = savedRange.current;
    if (editing && r && !r.collapsed && editorRef.current) {
      editorRef.current.focus();
      const s = window.getSelection(); s?.removeAllRanges(); s?.addRange(r);
      if (url) document.execCommand("createLink", false, url); else document.execCommand("unlink");
      editorRef.current.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    if (selected.length) editSel((e) => ({ ...e, link: url }));
  };

  /* ───────────── Teclado y portapapeles ───────────── */

  const openMaster = (id: string | false) => { setMasterMode(id); setSel([]); setEditing(null); setSorter(false); setTab("slide"); };
  /** Patrón de la diapositiva actual, para abrirlo desde los menús. */
  const slideMaster = () => { const s = deck?.slides[ci]; return s && !s.noMaster && s.master && deck?.masters?.some((m) => m.id === s.master) ? s.master : MAIN_MASTER; };
  const present = (fromCurrent: boolean, presenter = false) => { setEditing(null); setShow({ start: fromCurrent ? ci : 0, presenter }); };

  useEffect(() => {
    if (view !== "editor" || show || !deck) return;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t?.closest?.("input, textarea, select, [contenteditable=true]");
      const m = e.ctrlKey || e.metaKey;
      if (e.key === "F5") { e.preventDefault(); present(e.shiftKey); return; }
      if (m && e.key === "Enter") { e.preventDefault(); present(false); return; }
      if (m && (e.key === "f" || e.key === "h") && !e.altKey) { e.preventDefault(); setFindOpen(true); return; }
      if (e.key === "Escape" && painter) { setPainter(null); return; }
      if (e.key === "Escape" && drawing) { setDrawing(false); return; }
      if (editing) {
        if (e.key === "Escape") { e.preventDefault(); setEditing(null); }
        return;
      }
      if (typing || t?.closest?.("[role=dialog], .st-header")) return;
      const k = e.key.toLowerCase();
      if (m && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (m && k === "y") { e.preventDefault(); redo(); return; }
      if (m && k === "m") { e.preventDefault(); addSlide(); return; }
      if (area === "thumbs") {
        if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); delSlide(); return; }
        if (m && k === "d") { e.preventDefault(); dupSlide(); return; }
        if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); if (e.altKey) moveSlide(ci, ci + 1); else go(ci + 1); return; }
        if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); if (e.altKey) moveSlide(ci, ci - 1); else go(ci - 1); return; }
      }
      if (e.key === "PageDown") { e.preventDefault(); go(ci + 1); return; }
      if (e.key === "PageUp") { e.preventDefault(); go(ci - 1); return; }
      if (m && k === "a") { e.preventDefault(); setSel(slide?.els.map((x) => x.id) ?? []); setArea("canvas"); return; }
      if (!sel.length) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(); return; }
      if (e.key === "Escape") { setSel([]); return; }
      if (m && k === "d") { e.preventDefault(); duplicate(); return; }
      if (m && k === "g") { e.preventDefault(); if (e.shiftKey) ungroup(); else group(); return; }
      if (m && k === "b") { e.preventDefault(); inline("bold", "bold"); return; }
      if (m && k === "i") { e.preventDefault(); inline("italic", "italic"); return; }
      if (m && k === "u") { e.preventDefault(); inline("underline", "bold"); return; }
      if (e.key === "Enter" && selected.length === 1 && (selected[0].kind === "text" || selected[0].kind === "shape")) { e.preventDefault(); setEditing(selected[0].id); return; }
      if (e.key === "Tab" && slide?.els.length) {
        e.preventDefault();
        const i = slide.els.findIndex((x) => x.id === sel[sel.length - 1]);
        const n = slide.els[(i + (e.shiftKey ? -1 : 1) + slide.els.length) % slide.els.length];
        setSel([n.id]);
        return;
      }
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (arrows[e.key]) {
        e.preventDefault();
        const [dx, dy] = arrows[e.key].map((v) => v * (e.shiftKey ? 20 : 2));
        editSel((x) => (x.locked ? x : { ...x, x: x.x + dx, y: x.y + dy }));
        return;
      }
      if (e.key.length === 1 && !m && !e.altKey && selected.length === 1 && (selected[0].kind === "text" || selected[0].kind === "shape")) setEditing(selected[0].id);
    };
    const onCopy = (e: ClipboardEvent) => {
      if (editing || (e.target as HTMLElement)?.closest?.("input, textarea, [contenteditable=true]") || !selected.length) return;
      e.preventDefault();
      clip.current = structuredClone(selected);
      e.clipboardData?.setData("text/plain", CLIP_MARK + JSON.stringify(selected));
      if (e.type === "cut") remove();
    };
    const onPaste = (e: ClipboardEvent) => {
      if (editing || (e.target as HTMLElement)?.closest?.("input, textarea, [contenteditable=true]")) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (files.length) { e.preventDefault(); for (const f of files) void addImage(f); return; }
      const txt = e.clipboardData?.getData("text/plain") ?? "";
      if (txt.startsWith(CLIP_MARK)) { e.preventDefault(); try { pasteEls(JSON.parse(txt.slice(CLIP_MARK.length)) as El[]); } catch { /* nada */ } return; }
      if (txt.trim()) {
        e.preventDefault();
        if (txt.includes("\t")) {
          const rows = txt.replace(/\r/g, "").replace(/\n$/, "").split("\n").map((l) => l.split("\t"));
          insert({ id: elId(), kind: "table", x: 200, y: 300, w: 1520, h: Math.min(700, 80 * rows.length), header: true, rows } as TableEl);
        } else insert({ id: elId(), kind: "text", x: 260, y: 400, w: 1400, h: 200, html: txt.split(/\n+/).map((l) => `<p>${l.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`).join(""), style: { font: "@body", size: 40, color: "@ink" } });
        return;
      }
      if (clip.current) { e.preventDefault(); pasteEls(clip.current); }
    };
    window.addEventListener("keydown", key);
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCopy);
    document.addEventListener("paste", onPaste);
    return () => { window.removeEventListener("keydown", key); document.removeEventListener("copy", onCopy); document.removeEventListener("cut", onCopy); document.removeEventListener("paste", onPaste); };
  });

  useEffect(() => {
    if (!ctx) return;
    const close = (e: Event) => { if (!(e.target as Element)?.closest?.(".cl-ctx")) setCtx(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setCtx(null); };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("keydown", esc); };
  }, [ctx]);

  /* ───────────── Menús ───────────── */

  const menus: MenuDef[] = [
    { title: tt("Archivo"), items: [
      { sub: tt("Nueva"), items: [...TEMPLATES.map((t) => ({ label: t.name, run: () => void create(t.id) })), ...mineTpl.map((t) => ({ label: `${t.name} · ${tt("Mía")}`, run: () => void create(`mine:${t.id}`) }))] },
      { label: tt("Guardar como plantilla…"), run: () => setMineOpen("templates") },
      { label: tt("Mis presentaciones…"), run: () => setView("library") },
      { label: tt("Abrir PowerPoint o .gremio…"), sc: `${mod}O`, run: () => fileRef.current?.click() },
      "-",
      { sub: tt("Descargar"), items: [
        { label: tt("PowerPoint (.pptx)"), run: () => void exportAs("pptx") },
        { label: tt("PDF (.pdf)"), run: () => void exportAs("pdf") },
        { label: tt("Vídeo (.mp4 o .webm)…"), run: () => setVideoOpen(true) },
        { label: tt("Gremio (.gremio)"), run: () => void exportAs("gremio") },
        { label: tt("Esta diapositiva como imagen (.png)"), run: () => void exportAs("png") },
      ] },
      { label: tt("Colaborar…"), run: () => setCollabOpen(true) },
      "-",
      { label: tt("Imprimir o guardar como PDF…"), sc: `${mod}P`, run: () => setPrinting("slides") },
      { label: tt("Imprimir con notas del orador…"), run: () => setPrinting("notes") },
    ] },
    { title: tt("Edición"), items: [
      { label: tt("Deshacer"), sc: `${mod}Z`, run: undo, disabled: !hist.current.past.length },
      { label: tt("Rehacer"), sc: `${mod}Y`, run: redo, disabled: !hist.current.future.length },
      "-",
      { label: tt("Cortar"), sc: `${mod}X`, run: () => copy(true), disabled: !sel.length },
      { label: tt("Copiar"), sc: `${mod}C`, run: () => copy(), disabled: !sel.length },
      { label: tt("Pegar"), sc: `${mod}V`, run: () => clip.current && pasteEls(clip.current), disabled: !clip.current },
      { label: tt("Duplicar"), sc: `${mod}D`, run: duplicate, disabled: !sel.length },
      { label: tt("Eliminar"), sc: "Supr", run: remove, disabled: !sel.length },
      "-",
      { label: tt("Seleccionar todo"), sc: `${mod}A`, run: () => setSel(slide?.els.map((x) => x.id) ?? []) },
      "-",
      { label: tt("Buscar y reemplazar…"), sc: `${mod}F`, run: () => setFindOpen(true) },
      { label: tt("Copiar formato"), run: () => selected.length === 1 && setPainter(selected[0]), disabled: selected.length !== 1 },
    ] },
    { title: tt("Insertar"), items: [
      { sub: tt("Nueva diapositiva"), items: LAYOUTS.map((l) => ({ label: l.name, run: () => addSlide(l.id) })) },
      ...(masterList.length ? [{ sub: tt("Desde el patrón"), items: masterList.map((x) => ({ label: x.name, run: () => addFromMaster(x.id) })) }] : []),
      { label: tt("Duplicar diapositiva"), run: () => dupSlide() },
      "-",
      { label: tt("Cuadro de texto"), run: addText },
      { sub: tt("Forma"), items: SHAPES.map((s) => ({ label: tt(s.label), run: () => addShape(s.id) })) },
      { label: tt("Línea"), run: () => addLine() },
      { label: tt("Flecha"), run: () => addLine(true) },
      { label: tt("Forma libre"), run: () => { setSel([]); setDrawing(true); } },
      { label: tt("Icono…"), run: () => setIconsOpen(true) },
      { label: tt("Mis imágenes…"), run: () => setMineOpen("images") },
      { label: tt("Gráfico de Cajal…"), run: () => setLinkOpen("cajal") },
      { label: tt("Dibujo de Gaudí…"), run: () => setLinkOpen("vector") },
      { label: tt("Guion o escena de Lope…"), run: () => setLinkOpen("guion") },
      { label: tt("Imagen…"), run: () => imgRef.current?.click() },
      { label: tt("Vídeo o audio…"), run: () => mediaRef.current?.click() },
      { label: tt("Tabla"), run: addTable },
      { label: tt("Gráfico"), run: addChart },
    ] },
    { title: tt("Diapositiva"), items: [
      { label: tt("Nueva diapositiva"), sc: `${mod}M`, run: () => addSlide() },
      { label: tt("Duplicar diapositiva"), run: () => dupSlide() },
      { label: tt("Eliminar diapositiva"), run: () => delSlide() },
      { label: slide?.hidden ? tt("Mostrar diapositiva") : tt("Ocultar diapositiva"), run: () => editSlide((s) => ({ ...s, hidden: !s.hidden || undefined })) },
      "-",
      { label: tt("Subir"), run: () => moveSlide(ci, ci - 1), disabled: ci === 0 },
      { label: tt("Bajar"), run: () => moveSlide(ci, ci + 1), disabled: !deck || ci >= deck.slides.length - 1 },
      "-",
      { sub: tt("Tema"), items: [...(deck?.custom ? ["custom" as const] : []), ...(Object.keys(THEMES) as ThemeId[])].map((id) => ({ label: id === "custom" ? deck!.custom!.name : THEMES[id].name, checked: deck?.theme === id, run: () => deck && commit({ ...deck, theme: id }) })) },
      { label: tt("Diseño, fondo y transición…"), run: () => setTab("slide") },
      "-",
      { label: tt("Patrón de diapositivas"), checked: !!masterMode, run: () => openMaster(masterMode ? false : slideMaster()) },
    ] },
    { title: tt("Organizar"), items: [
      { label: tt("Traer al frente"), run: () => arrange("front"), disabled: !sel.length },
      { label: tt("Traer adelante"), run: () => arrange("forward"), disabled: !sel.length },
      { label: tt("Enviar atrás"), run: () => arrange("backward"), disabled: !sel.length },
      { label: tt("Enviar al fondo"), run: () => arrange("back"), disabled: !sel.length },
      "-",
      { sub: tt("Alinear"), items: [
        { label: tt("A la izquierda"), run: () => align("left") }, { label: tt("Al centro"), run: () => align("hcenter") }, { label: tt("A la derecha"), run: () => align("right") },
        "-", { label: tt("Arriba"), run: () => align("top") }, { label: tt("En medio"), run: () => align("vcenter") }, { label: tt("Abajo"), run: () => align("bottom") },
      ] },
      { label: tt("Distribuir en horizontal"), run: () => align("dh"), disabled: sel.length < 3 },
      { label: tt("Distribuir en vertical"), run: () => align("dv"), disabled: sel.length < 3 },
      "-",
      { label: tt("Agrupar"), sc: `${mod}G`, run: group, disabled: sel.length < 2 },
      { label: tt("Desagrupar"), sc: `Mayús+${mod}G`, run: ungroup, disabled: !selected.some((e) => e.group) },
    ] },
    { title: tt("Ver"), items: [
      { label: tt("Notas del orador"), checked: notesOpen, run: () => setNotesOpen((o) => !o) },
      { label: tt("Inspector"), checked: inspOpen, run: () => setInspOpen((o) => !o) },
      { label: tt("Comentarios"), checked: review === "comments", run: () => setReview((r) => (r === "comments" ? null : "comments")) },
      { label: tt("Historial de versiones"), checked: review === "versions", run: () => setReview((r) => (r === "versions" ? null : "versions")) },
      { label: tt("Ortografía"), checked: review === "spell", run: () => setReview((r) => (r === "spell" ? null : "spell")) },
      { label: tt("Accesibilidad"), checked: review === "a11y", run: () => setReview((r) => (r === "a11y" ? null : "a11y")) },
      { label: tt("Clasificador de diapositivas"), checked: sorter, run: () => setSorter((o) => !o) },
      { label: tt("Patrón de diapositivas"), checked: !!masterMode, run: () => openMaster(masterMode ? false : slideMaster()) },
      "-",
      { label: tt("Cuadrícula"), checked: grid, run: () => setGrid((o) => !o) },
      { label: tt("Ajustar a la cuadrícula"), checked: snapGrid, run: () => setSnapGrid((o) => !o) },
      "-",
      { label: tt("Ajustar a la ventana"), run: () => setZoom(100) },
    ] },
    { title: tt("Presentar"), items: [
      { label: tt("Desde el principio"), sc: "F5", run: () => present(false) },
      { label: tt("Desde esta diapositiva"), sc: "Mayús+F5", run: () => present(true) },
      { label: tt("Vista del orador"), run: () => present(true, true) },
      "-",
      { label: tt("Ensayar los tiempos"), run: () => setShow({ start: 0, presenter: false, rehearse: true }) },
      { label: tt("Grabar narración…"), run: () => setNarrOpen(true) },
      { label: tt("Quitar las narraciones"), disabled: !deck?.slides.some((x) => x.narration), run: () => editDeck((d) => ({ ...d, slides: d.slides.map((x) => ({ ...x, narration: undefined })) })) },
      { label: tt("Quitar los tiempos"), disabled: !deck?.slides.some((x) => x.auto), run: () => editDeck((d) => ({ ...d, slides: d.slides.map((x) => ({ ...x, auto: undefined })) })) },
    ] },
  ];

  const elContext = (e: React.MouseEvent, id: string | null) => {
    setArea("canvas");
    const ids = id ? (sel.includes(id) ? sel : expandGroups([id], slide?.els ?? [])) : [];
    if (id && !sel.includes(id)) setSel(ids);
    const has = ids.length > 0;
    setCtx({ x: e.clientX, y: e.clientY, items: has ? [
      { label: tt("Cortar"), sc: `${mod}X`, run: () => copy(true) },
      { label: tt("Copiar"), sc: `${mod}C`, run: () => copy() },
      { label: tt("Pegar"), sc: `${mod}V`, run: () => clip.current && pasteEls(clip.current) },
      { label: tt("Duplicar"), sc: `${mod}D`, run: duplicate },
      "-",
      { label: tt("Traer al frente"), run: () => arrange("front") },
      { label: tt("Enviar al fondo"), run: () => arrange("back") },
      { label: tt("Animación…"), run: () => setTab("anim") },
      ...(ids.length > 1 ? [{ label: tt("Agrupar"), sc: `${mod}G`, run: group }] : []),
      ...(slide?.els.some((x) => ids.includes(x.id) && x.group) ? [{ label: tt("Desagrupar"), sc: `Mayús+${mod}G`, run: ungroup }] : []),
      "-",
      { label: tt("Eliminar"), sc: "Supr", run: remove, danger: true },
    ] : [
      { label: tt("Pegar"), sc: `${mod}V`, run: () => clip.current && pasteEls(clip.current) },
      { label: tt("Nueva diapositiva"), sc: `${mod}M`, run: () => addSlide() },
      { label: tt("Cuadro de texto"), run: addText },
      { label: tt("Diseño, fondo y transición…"), run: () => { setSel([]); setTab("slide"); } },
    ] });
  };
  const thumbContext = (e: React.MouseEvent, i: number) => {
    setArea("thumbs");
    setCtx({ x: e.clientX, y: e.clientY, items: [
      { label: tt("Nueva diapositiva"), sc: `${mod}M`, run: () => addSlide() },
      { label: tt("Duplicar diapositiva"), run: () => dupSlide(i) },
      { label: deck?.slides[i]?.hidden ? tt("Mostrar diapositiva") : tt("Ocultar diapositiva"), run: () => editSlideAt(i, (s) => ({ ...s, hidden: !s.hidden || undefined })) },
      { label: tt("Presentar desde aquí"), run: () => { setCur(i); setShow({ start: i, presenter: false }); } },
      "-",
      deck?.sections?.some((x) => x.start === deck.slides[i]?.id)
        ? { label: tt("Quitar la sección"), run: () => editDeck((d) => ({ ...d, sections: d.sections?.filter((x) => x.start !== d.slides[i]?.id) })) }
        : { label: tt("Añadir sección aquí"), run: () => editDeck((d) => ({ ...d, sections: [...(d.sections ?? []), { id: elId(), name: tt("Sección {0}", (d.sections?.length ?? 0) + 1), start: d.slides[i].id }] })) },
      "-",
      { label: tt("Subir"), run: () => moveSlide(i, i - 1) },
      { label: tt("Bajar"), run: () => moveSlide(i, i + 1) },
      "-",
      { label: tt("Eliminar diapositiva"), sc: "Supr", run: () => delSlide(i), danger: true },
    ] });
  };

  /* ───────────── Biblioteca ───────────── */

  if (view === "library" || !deck || !slide) {
    return (
      <AppFrame app="diapositivas" title={tt("Mis presentaciones")}>
        <Toaster position="bottom-center" richColors closeButton />
        <Library
          back={deck ? { label: tt("Volver a la presentación"), onClick: () => setView("editor") } : undefined}
          app="diapositivas" heading={tt("Mis presentaciones")} newLabel={tt("Nueva presentación")}
          items={items.map((e) => ({ id: e.id, title: e.title, updatedAt: e.updatedAt, meta: e.meta, preview: e.preview, thumb: e.thumb }))}
          templates={[...TEMPLATES.map((t) => ({ id: t.id, name: t.name, description: t.description, tag: t.tag, kind: t.kind })), ...mineTpl.map((t) => ({ id: `mine:${t.id}`, name: t.name, description: tt("Plantilla guardada por ti"), tag: tt("Mía"), kind: tt("{0} diapositivas", t.data.slides.length), art: "blank" }))]}
          accept={ACCEPT} onImport={(f) => void importFile(f)}
          onOpen={async (id) => { const d = await store.get(id); if (d) open(d); }}
          onCreate={(t) => void create(t)}
          onRename={async (id, title) => { const d = await store.get(id); if (!d) return; const n = { ...d, title, updatedAt: new Date().toISOString() }; await saveDeck(n); if (deck?.id === id) setDeck(n); }}
          onDuplicate={async (id) => { const d = await store.get(id); if (!d) return; await saveDeck(newDeck(tt("{0} (copia)", d.title), d.slides.map(cloneSlide), d.theme)); }}
          onDelete={async (id) => { await store.remove(id); if (deck?.id === id) setDeck(null); }}
        />
      </AppFrame>
    );
  }

  if (show) return <Show deck={deck} start={show.start} presenter={show.presenter} rehearse={show.rehearse}
    onRehearsed={(times) => { editDeck((d) => ({ ...d, slides: d.slides.map((x) => (times[x.id] ? { ...x, auto: times[x.id] } : x)) })); toast.success(tt("Tiempos guardados: cada diapositiva avanzará sola.")); }}
    onExit={(last) => { setShow(null); if (last >= 0) setCur(last); }} />;

  const one = selected.length === 1 ? selected[0] : null;
  const hasText = textEls.length > 0 || !!editing;
  const words = deck.slides.reduce((n, s) => n + s.els.reduce((m, e) => m + ("html" in e && e.html ? plain(e.html).split(/\s+/).filter(Boolean).length : 0), 0), 0);

  /* ───────────── Editor ───────────── */

  return (
    <AppFrame app="diapositivas" title={deck.title}>
      <Toaster position="bottom-center" richColors closeButton />
      <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
      <input ref={imgRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void addImage(f); e.target.value = ""; }} />
      <input ref={mediaRef} type="file" accept="video/*,audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void addMedia(f); e.target.value = ""; }} />
      <input ref={replaceRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void replaceImage(f); e.target.value = ""; }} />
      <AppHeader
        app="diapositivas"
        onAppClick={() => setView("library")}
        title={deck.title}
        onTitle={(title) => commit({ ...deck, title }, false)}
        titlePlaceholder={tt("Presentación sin título")}
        save={save}
        menus={menus}
        actions={<>
          <CollabBadge session={openRoom} onClick={() => setCollabOpen(true)} />
          <ActionButton onClick={() => void exportAs("pptx")} title={tt("Descargar como PowerPoint (.pptx)")}><Download /> PPTX</ActionButton>
          <ActionButton onClick={() => present(true, true)} title={tt("Vista del orador")}><MonitorPlay /></ActionButton>
          <ActionButton primary onClick={() => present(false)} title={tt("Presentar desde el principio (F5)")}><Play /> {tt("Presentar")}</ActionButton>
        </>}
      />
      <Toolbar>
        <ToolGroup>
          <ToolButton title={tt("Deshacer")} onClick={undo} disabled={!hist.current.past.length}><Undo2 /></ToolButton>
          <ToolButton title={tt("Rehacer")} onClick={redo} disabled={!hist.current.future.length}><Redo2 /></ToolButton>
        </ToolGroup>
        <ToolGroup>
          <Popover wide icon={<><Plus /><span className="cl-tb-label">{tt("Diapositiva")}</span></>} label={tt("Nueva diapositiva")}>
            {(close) => <div className="cl-layout-menu">{LAYOUTS.map((l) => (
              <button key={l.id} type="button" className="cl-layout" onClick={() => { addSlide(l.id); close(); }}>
                <SlideStage slide={{ ...newSlide(l.id, { title: l.id === "number" ? "87 %" : l.name, sub: " " }, frame), id: `m-${l.id}` }} theme={theme} scale={0.06 * Math.min(1920 / frame.w, 1080 / frame.h)} frame={frame} />
                <span>{l.name}</span>
              </button>
            ))}</div>}
          </Popover>
        </ToolGroup>
        <ToolGroup>
          <ToolButton title={tt("Cuadro de texto")} onClick={addText}><Type /></ToolButton>
          <Popover icon={<Shapes />} label={tt("Formas")}>
            {(close) => <div className="cl-shape-menu">
              {SHAPES.map((s) => <button key={s.id} type="button" title={tt(s.label)} aria-label={tt(s.label)} onClick={() => { addShape(s.id); close(); }}><svg viewBox="-2 -2 36 36" width="30" height="30"><path d={shapePath(s.id, 32, s.id === "arrow" || s.id === "pill" ? 18 : 32)} transform={s.id === "arrow" || s.id === "pill" ? "translate(0 7)" : undefined} /></svg></button>)}
              <button type="button" title={tt("Línea")} aria-label={tt("Línea")} onClick={() => { addLine(); close(); }}><Minus /></button>
              <button type="button" title={tt("Flecha")} aria-label={tt("Flecha")} onClick={() => { addLine(true); close(); }}><svg viewBox="0 0 32 32" width="30" height="30"><path d="M4 16h20M18 10l7 6-7 6" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
              <button type="button" title={tt("Forma libre")} aria-label={tt("Forma libre")} onClick={() => { setSel([]); setDrawing(true); close(); }}><PenLine /></button>
              <button type="button" title={tt("Icono…")} aria-label={tt("Icono…")} onClick={() => { setIconsOpen(true); close(); }}><Smile /></button>
            </div>}
          </Popover>
          <ToolButton title={tt("Imagen")} onClick={() => imgRef.current?.click()}><ImageIcon /></ToolButton>
          <ToolButton title={tt("Vídeo o audio")} onClick={() => mediaRef.current?.click()}><Film /></ToolButton>
          <ToolButton title={tt("Tabla")} onClick={addTable}><Table2 /></ToolButton>
          <ToolButton title={tt("Gráfico")} onClick={addChart}><BarChart3 /></ToolButton>
        </ToolGroup>
        <ToolGroup>
          <ToolButton title={tt("Revisión: comentarios, versiones, ortografía y accesibilidad")} active={!!review} onClick={() => setReview((r) => (r ? null : "comments"))}><MessageSquareText /></ToolButton>
          <ToolButton title={tt("Copiar formato")} active={!!painter} disabled={!painter && selected.length !== 1} onClick={() => setPainter(painter ? null : selected[0])}><Paintbrush /></ToolButton>
          <LinkPopover deck={deck} disabled={!editing && !selected.length} current={!editing && selected.length === 1 ? selected[0].link : undefined} onOpen={saveRange} onApply={applyLink} />
        </ToolGroup>
        <ToolGroup>
          <select className="st-select cl-font" aria-label={tt("Tipo de letra")} disabled={!hasText} value={curSt.font ?? "@body"} onChange={(e) => setStyle((s) => ({ ...s, font: e.target.value }))}>
            <option value="@head">{tt("Títulos ({0})", theme.head)}</option>
            <option value="@body">{tt("Cuerpo ({0})", theme.body)}</option>
            {fontChoices(deck).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            {curSt.font && curSt.font[0] !== "@" && !fontChoices(deck).some((f) => f.id === curSt.font) && <option value={curSt.font}>{curSt.font}</option>}
          </select>
          <select className="st-select cl-size" aria-label={tt("Tamaño de letra")} disabled={!hasText} value={curSt.size ?? 40} onChange={(e) => setStyle((s) => ({ ...s, size: Number(e.target.value) }))}>
            {(SIZES.includes(curSt.size ?? 40) ? SIZES : [...SIZES, curSt.size!].sort((a, b) => a - b)).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          <ToolButton title={tt("Negrita")} disabled={!hasText} active={!!curSt.bold} onMouseDown={(e) => e.preventDefault()} onClick={() => inline("bold", "bold")}><Bold /></ToolButton>
          <ToolButton title={tt("Cursiva")} disabled={!hasText} active={!!curSt.italic} onMouseDown={(e) => e.preventDefault()} onClick={() => inline("italic", "italic")}><Italic /></ToolButton>
          <ToolButton title={tt("Subrayado")} disabled={!hasText} onMouseDown={(e) => e.preventDefault()} onClick={() => inline("underline", "bold")}><Underline /></ToolButton>
          <ToolButton title={tt("Tachado")} disabled={!hasText} onMouseDown={(e) => e.preventDefault()} onClick={() => inline("strikeThrough", "bold")}><Strikethrough /></ToolButton>
          <span onMouseDown={(e) => e.preventDefault()} className={hasText ? "" : "is-disabled"}><ColorField label={tt("Color del texto")} value={curSt.color ?? "@ink"} theme={theme} onChange={textColor} /></span>
        </ToolGroup>
        <ToolGroup>
          {([["left", AlignLeft, tt("Alinear a la izquierda")], ["center", AlignCenter, tt("Centrar")], ["right", AlignRight, tt("Alinear a la derecha")]] as const).map(([a, Icon, label]) => (
            <ToolButton key={a} title={label} disabled={!hasText} active={(curSt.align ?? "left") === a && hasText} onMouseDown={(e) => e.preventDefault()} onClick={() => setStyle((s) => ({ ...s, align: a }))}><Icon /></ToolButton>
          ))}
          <ToolButton title={tt("Viñetas")} disabled={!hasText} onMouseDown={(e) => e.preventDefault()} onClick={() => listToggle(false)}><List /></ToolButton>
          <ToolButton title={tt("Lista numerada")} disabled={!hasText} onMouseDown={(e) => e.preventDefault()} onClick={() => listToggle(true)}><ListOrdered /></ToolButton>
        </ToolGroup>
      </Toolbar>

      {sorter ? (
        <div className="cl-body cl-sorter" onPointerDown={() => setArea("thumbs")}>
          <Thumbs onSections={(f) => editDeck((d) => ({ ...d, sections: f(d.sections ?? []) }))} deck={deck} theme={theme} current={ci} scale={0.13} grid onPick={(i) => { setArea("thumbs"); go(i); }} onOpen={(i) => { go(i); setSorter(false); }} onMove={moveSlide} onContext={thumbContext} onAdd={() => addSlide()} />
        </div>
      ) : (
      <div className="cl-body">
        <div className="cl-side" onPointerDown={() => setArea("thumbs")}>
          <Thumbs onSections={(f) => editDeck((d) => ({ ...d, sections: f(d.sections ?? []) }))} deck={deck} theme={theme} current={masterMode ? -1 : ci} onPick={(i) => { setArea("thumbs"); setMasterMode(false); go(i); }} onMove={moveSlide} onContext={thumbContext} onAdd={() => addSlide()} />
        </div>
        <div className="cl-center">
          <div className="cl-area" ref={areaRef} onPointerDown={(e) => { setArea("canvas"); if (e.target === e.currentTarget) { setSel([]); setEditing(null); } }}
            onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
            onDrop={(e) => {
              const files = Array.from(e.dataTransfer.files);
              if (!files.length) return;
              e.preventDefault();
              const img = files.find((f) => f.type.startsWith("image/"));
              const media = files.find((f) => f.type.startsWith("video/") || f.type.startsWith("audio/"));
              const r = (e.currentTarget.querySelector(".cl-canvas") as HTMLElement)?.getBoundingClientRect();
              const at: [number, number] | undefined = r ? [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale] : undefined;
              if (img) void addImage(img, at);
              else if (media) void addMedia(media, at);
              else void importFile(files[0]);
            }}>
            <div className="cl-canvas-wrap" style={{ minWidth: frame.w * scale + 48, minHeight: frame.h * scale + 48 }} onPointerDown={(e) => { if (e.target === e.currentTarget) { setSel([]); setEditing(null); setArea("canvas"); } }}>
              {masterMode && <div className="cl-master-bar"><LayoutTemplate size={14} /> {tt("Editando el patrón de diapositivas")}<button type="button" className="st-action" onClick={() => openMaster(false)}>{tt("Cerrar el patrón")}</button></div>}
              <Canvas
                frame={masterMode ? { ...frame, master: undefined, masters: undefined } : frame}
                slide={slide} theme={theme} scale={scale} sel={sel} editing={editing} others={others} editorRef={editorRef}
                onSelect={pickCanvas} grid={grid} snapGrid={snapGrid} painting={!!painter} footer={!masterMode && deck.footer ? { f: deck.footer, n: ci + 1 } : undefined}
                onEdit={(f, h) => editEls((els) => {
                  // Un marcador que se mueve o cambia de tamaño a mano deja de seguir al patrón
                  const next = f(els);
                  if (masterRef.current) return next;
                  const old = new Map(els.map((e) => [e.id, e]));
                  return next.map((e) => { const o = old.get(e.id); return e.ph && !e.phLocal && o && (o.x !== e.x || o.y !== e.y || o.w !== e.w || o.h !== e.h || o.rot !== e.rot) ? { ...e, phLocal: true } : e; });
                }, h)}
                onStartEdit={(id) => { setSel([id]); setEditing(id); setTab("format"); }}
                onEndEdit={() => setEditing(null)}
                onContext={elContext}
                drawing={drawing} onDrawn={addFree}
              />
              {drawing && <div className="cl-master-bar is-draw"><PenLine size={14} /> {tt("Dibuja la forma con el dedo, el lápiz o el ratón. Si terminas cerca del inicio, se cierra.")}<button type="button" className="st-action" onClick={() => setDrawing(false)}>{tt("Cancelar")}</button></div>}
            </div>
          </div>
          {notesOpen && !masterMode && (
            <div className="cl-notes">
              <textarea value={slide.notes} placeholder={tt("Notas del orador: solo las verás tú en la vista del orador.")} aria-label={tt("Notas del orador")}
                onFocus={() => { notesFirst.current = true; }}
                onChange={(e) => { const v = e.target.value; editSlide((s) => ({ ...s, notes: v }), notesFirst.current); notesFirst.current = false; }} />
            </div>
          )}
        </div>
        {review && <ReviewPanel deck={deck} ci={ci} selEl={selected.length === 1 ? selected[0] : null} tab={review} setTab={setReview} onClose={() => setReview(null)}
          editDeck={(f) => editDeck(f)} onGo={(i, el) => { setMasterMode(false); go(i); if (el) setTimeout(() => setSel([el]), 0); }} />}
        {inspOpen && !review && <Inspector
          tab={tab} setTab={setTab} deck={deck} slide={slide} theme={theme} sel={selected}
          setTheme={(id) => commit({ ...deck, theme: id })}
          editDeck={(f) => commit(f(deck))} group={group} ungroup={ungroup}
          editSlide={(f) => editSlide(f)}
          editEls={(f) => editSel(f)}
          editAll={(f) => commit({ ...deck, slides: deck.slides.map(f) })}
          arrange={arrange} align={align} remove={remove} duplicate={duplicate} replaceImage={() => replaceRef.current?.click()}
          master={masterMode || undefined} setMaster={openMaster} openMine={setMineOpen}
        />}
      </div>
      )}

      <StatusBar right={<>
        <button type="button" className={`cl-status-btn${notesOpen ? " is-on" : ""}`} onClick={() => setNotesOpen((o) => !o)} title={tt("Notas del orador")}><PanelBottom size={14} /> {tt("Notas")}</button>
        <button type="button" className={`cl-status-btn${inspOpen ? " is-on" : ""}`} onClick={() => setInspOpen((o) => !o)} title={tt("Inspector")}><PanelRight size={14} /> {tt("Inspector")}</button>
        <ZoomControl value={zoom} onChange={setZoom} min={40} max={300} step={10} />
      </>}>
        <span>{masterMode ? (masterMode === MAIN_MASTER ? tt("Patrón principal") : tt("Patrón «{0}»", deck.masters?.find((m) => m.id === masterMode)?.name ?? "")) : tt("Diapositiva {0} de {1}", ci + 1, deck.slides.length)}</span>
        <span>{theme.name}</span>
        <span>{words === 1 ? tt("1 palabra") : tt("{0} palabras", words)}</span>
        {one && <span>{`${Math.round(one.x)}, ${Math.round(one.y)} · ${Math.round(one.w)} × ${Math.round(one.h)}`}</span>}
        {selected.length > 1 && <span>{tt("{0} elementos", selected.length)}</span>}
        {painter && <span className="cl-status-paint">{tt("Haz clic en un elemento para pegar el formato (Esc para cancelar)")}</span>}
        {slideTitle(slide) && <span className="cl-status-title">{slideTitle(slide)}</span>}
      </StatusBar>

      {ctx && (
        <div className="cl-ctx" role="menu" style={{ left: Math.min(ctx.x, window.innerWidth - 240), top: Math.max(8, Math.min(ctx.y, window.innerHeight - 30 * ctx.items.length - 20)) }}>
          {ctx.items.map((it, i) => (it === "-" ? <div key={i} className="cl-ctx-sep" /> : (
            <button key={i} type="button" role="menuitem" className={it.danger ? "is-danger" : undefined} onClick={() => { setCtx(null); it.run(); }}>
              <span>{it.label}</span>{it.sc && <kbd>{it.sc}</kbd>}
            </button>
          )))}
        </div>
      )}
      {mineOpen && deck && <MineDialog deck={deck} theme={theme} initial={mineOpen} readImage={readImage} onClose={() => setMineOpen(null)}
        onApplyTheme={(t) => { commit({ ...deck, theme: "custom", custom: { ...t, id: "custom" } }); toast.success(tt("Tema «{0}» aplicado", t.name)); }}
        onInsertImage={(m) => { setMineOpen(null); const k = Math.min(1, 1200 / m.w, 800 / m.h); const w = Math.round(m.w * k), h = Math.round(m.h * k); insert({ id: elId(), kind: "image", src: m.src, x: Math.round((frame.w - w) / 2), y: Math.round((frame.h - h) / 2), w, h, fit: "cover", alt: m.name }); void addMyImage(m); }} />}
      {videoOpen && deck && <VideoDialog deck={deck} onClose={() => setVideoOpen(false)} onDone={(b, ext) => { setVideoOpen(false); download(b, `${fileSlug(deck.title || "presentacion")}.${ext}`); toast.success(tt("Vídeo listo")); }} />}
      {narrOpen && deck && <NarrationDialog deck={deck} theme={theme} start={ci} onClose={() => setNarrOpen(false)} onSave={(id, n) => editDeck((d) => ({ ...d, slides: d.slides.map((s) => (s.id === id ? { ...s, narration: n } : s)) }))} />}
      {linkOpen && <LinkPicker initial={linkOpen} onClose={() => setLinkOpen(null)} onPick={(o) => { setLinkOpen(null); addLinked(o); }} />}
      {iconsOpen && <IconPicker onClose={() => setIconsOpen(false)} onPick={(nodes, name) => { setIconsOpen(false); addIcon(nodes, name); }} />}
      {findOpen && <FindPanel deck={deck} onClose={() => setFindOpen(false)} onChange={(d) => commit(d)}
        onGo={(h) => { setSorter(false); setCur(h.si); setEditing(null); setSel(h.el ? [h.el] : []); if (h.notes) setNotesOpen(true); if (h.el) setTab("format"); }} />}
      {collabOpen && <CollabDialog kind="diapositivas" shared={deck.collab} session={openRoom} onShare={shareDeck} onStop={stopSharing} onClose={() => setCollabOpen(false)} />}
      {printing && createPortal(
        <div className={`cl-print is-${printing}`}>
          <style>{printing === "slides" ? `@page { size: ${(frame.w / 144).toFixed(3)}in ${(frame.h / 144).toFixed(3)}in; margin: 0; }` : "@page { size: A4 portrait; margin: 14mm; }"}</style>
          {deck.slides.filter((s) => !s.hidden).map((s, i) => (
            <div key={s.id} className="cl-print-page" style={printing === "slides" ? { width: `${frame.w / 144}in`, height: `${frame.h / 144}in` } : undefined}>
              <SlideStage slide={s} theme={theme} frame={frame} scale={printing === "slides" ? 96 / 144 : Math.min(680 / frame.w, 560 / frame.h)} footer={deck.footer ? { f: deck.footer, n: deck.slides.indexOf(s) + 1 } : undefined} />
              {printing === "notes" && <div className="cl-print-notes"><b>{tt("Diapositiva {0}", i + 1)}</b>{s.notes ? <p>{s.notes}</p> : <p className="cl-muted">{tt("Sin notas")}</p>}</div>}
            </div>
          ))}
        </div>, document.body)}
    </AppFrame>
  );
}
