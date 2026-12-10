import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast, Toaster } from "sonner";
import {
  AlignCenter, AlignLeft, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, BarChart3, Paintbrush, SquareFunction, Filter, TableCellsMerge, AlignRight, ArrowDownAZ, ArrowUpAZ, Bold, Download, Euro, Italic, Minus, PaintBucket, Percent, Plus, Redo2, Sigma, Snowflake, Strikethrough, Type, Underline, Undo2, WrapText, X,
} from "lucide-react";
import { ActionButton, AppFrame, AppHeader, StatusBar, ToolButton, ToolGroup, Toolbar, ZoomControl, type SaveState } from "@/suite/shell/AppShell";
import { Library } from "@/suite/shell/Library";
import type { MenuDef } from "@/suite/shell/menu";
import { mod } from "@/suite/shell/menu";
import { clearMenuParam, menuRequested, onRegistryChange, takeDocParam, takeInbox, type SuiteEntry } from "@/suite/storage/registry";
import { downloadAtelier, isAtelierName, readAtelierFile } from "@/suite/storage/atelier";
import { download, fileSlug } from "@/suite/sheets";
import { locale, tt } from "@/suite/i18n";
import { Grid, selRect, type GridHandle, type Sel } from "./components/Grid";
import { ChartLayer } from "./components/ChartLayer";
import { BorderMenu, applyBorders, type BorderPreset } from "./components/BorderMenu";
import { FormatDialog } from "./components/FormatDialog";
import { DedupeDialog, FunctionsDialog, NamesDialog, NoteDialog, PageSetupDialog, ShortcutsDialog, SortDialog, SplitDialog, fnArgs, fnDesc, fnName, type SortKey } from "./components/Dialogs";
import { fnInfo } from "./lib/fninfo";
import { othersOn, startCajalCollab, type CajalCollab } from "./lib/collab";
import { forgetRoom, newRoomId, rememberRoom, roomDoc, takeRoomParam } from "@/suite/collab/session";
import { useCollabSession, useCollabStatus } from "@/suite/collab/useCollab";
import { CollabBadge, CollabDialog } from "@/suite/collab/CollabDialog";
import { ChartPanel } from "./components/ChartPanel";
import { FindPanel, type FindHit } from "./components/FindPanel";
import { currentRegion } from "./lib/chart";
import { CondPanel } from "./components/CondPanel";
import { ValidPanel } from "./components/ValidPanel";
import { FilterMenu, ListMenu } from "./components/FilterMenu";
import { checkValue, columnValues, evalCond, expandToMerges, filterRange, hiddenRows, invalidCells, listOptions, mergeMap, validationAt } from "./lib/features";
import { Calc, FErr, FUNCTION_NAMES, renameSheetRefs } from "./lib/formula";
import { display, displayColor, editText, parseInput } from "./lib/format";
import { borders, cellFont } from "./components/Grid";
import { addr, blankSheet, colName, colW, key, type BorderLine, type PrintSetup, newChartId, newSheetId, parseRange, rowH, type Chart, type ChartType, type CondRule, type Validation, parseAddr, rectAddr, type CellStyle, type NumFmt, type Sheet, type Workbook } from "./lib/model";
import { clearRect, cloneSheet, copyRect, dedupeRect, fill, pasteClip, shiftAxis, sortRect, sortRectBy, usedRange, withSheet, type Clip } from "./lib/ops";
import { exportCsv, exportXlsx, importXlsx, parseDelimited, sheetFromRows } from "./lib/xlsx";
import { TEMPLATES } from "./lib/templates";
import { fromAtelier, newBook, saveBook, store, toAtelier } from "./lib/store";
import "./hojas.css";

const ACCEPT = ".xlsx,.csv,.tsv,.txt,.gremio,.atelier";
const SWATCHES = ["#1E1E1C", "#55703D", "#6E8A52", "#2F6FD0", "#C6413A", "#D07A1F", "#8B4FC7", "#16858F", "#FFFFFF", "#DCE5CD", "#FBE7C6", "#DCE8F7", "#F7DCDA", "#EDE3F7", "#E6E3DA", "#FFF6B3"];
const FORMATS: { id: NumFmt; label: string }[] = [
  { id: "general", label: "General" }, { id: "number", label: tt("Número") }, { id: "currency", label: tt("Moneda (€)") },
  { id: "accounting", label: tt("Contabilidad") }, { id: "percent", label: tt("Porcentaje") }, { id: "scientific", label: tt("Científico") },
  { id: "fraction", label: tt("Fracción") }, { id: "date", label: tt("Fecha") }, { id: "time", label: tt("Hora") }, { id: "datetime", label: tt("Fecha y hora") },
  { id: "text", label: tt("Texto") }, { id: "custom", label: tt("Personalizado") },
];
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36];
const TAB_COLORS = ["#C6413A", "#D07A1F", "#E2A300", "#2E8A2A", "#16858F", "#2F6BC4", "#6A52C9", "#D86C9C"];
type Dlg = null | "format" | "note" | "functions" | "names" | "setup" | "sort" | "dedupe" | "split" | "keys";
const ORIGIN: Sel = { anchor: [0, 0], focus: [0, 0] };

/** Selector de color compacto (texto o relleno). */
function ColorPick({ icon, label, value, onPick }: { icon: React.ReactNode; label: string; value?: string; onPick: (c?: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);
  return (
    <div className="cj-color" ref={ref}>
      <ToolButton title={label} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {icon}<span className="cj-color-bar" style={{ background: value ?? "transparent" }} />
      </ToolButton>
      {open && (
        <div className="cj-pop" role="dialog" aria-label={label}>
          <div className="cj-swatches">{SWATCHES.map((c) => <button key={c} type="button" aria-label={c} style={{ background: c }} onClick={() => { onPick(c); setOpen(false); }} />)}</div>
          <button type="button" className="cj-pop-none" onClick={() => { onPick(undefined); setOpen(false); }}><X size={12} /> {tt("Sin color")}</button>
        </div>
      )}
    </div>
  );
}

type CtxItem = { label: string; run: () => void; sc?: string; danger?: boolean } | { swatches: string[]; current?: string; pick: (c?: string) => void } | "-";

export default function CajalApp() {
  const [items, setItems] = useState<SuiteEntry[]>([]);
  const [book, setBook] = useState<Workbook | null>(null);
  const [view, setView] = useState<"editor" | "library">(() => (menuRequested() ? "library" : "editor"));
  useEffect(clearMenuParam, []);
  const [sel, setSelState] = useState<Sel>(ORIGIN);
  const [edit, setEditState] = useState<string | null>(null);
  // Copias síncronas: al teclear deprisa, las teclas llegan antes de que React repinte
  const selRef = useRef<Sel>(ORIGIN);
  const editRef = useRef<string | null>(null);
  const setSel = useCallback((s: Sel) => { selRef.current = s; setSelState(s); }, []);
  const setEdit = useCallback((v: string | null | ((prev: string | null) => string | null)) => {
    editRef.current = typeof v === "function" ? v(editRef.current) : v;
    setEditState(editRef.current);
  }, []);
  const [editMode, setEditMode] = useState<"enter" | "edit">("enter");
  const [clip, setClip] = useState<(Clip & { text: string }) | null>(null);
  const [zoom, setZoom] = useState(100);
  const [grid, setGrid] = useState(true);
  const [save, setSave] = useState<SaveState>("saved");
  const [ctx, setCtx] = useState<{ x: number; y: number; items?: CtxItem[] } | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [nameBox, setNameBox] = useState<string | null>(null);
  const [chartSel, setChartSel] = useState<string | null>(null);
  const [chartPanel, setChartPanel] = useState(false);
  const [find, setFind] = useState<null | "find" | "replace">(null);
  const [panel, setPanel] = useState<null | "cond" | "valid">(null);
  const [menu, setMenu] = useState<null | { kind: "filter"; c: number; x: number; y: number } | { kind: "list"; x: number; y: number }>(null);
  const [dlg, setDlg] = useState<Dlg>(null);
  const [collabOpen, setCollabOpen] = useState(false);
  const [painter, setPainter] = useState<{ st: CellStyle[][]; keep: boolean } | null>(null);
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  const hist = useRef<{ past: Workbook[]; future: Workbook[] }>({ past: [], future: [] });
  const gridRef = useRef<GridHandle>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fxRef = useRef<HTMLTextAreaElement>(null);
  const pick = useRef<{ start: number; end: number } | null>(null);
  const saveTimer = useRef<number>(0);

  useEffect(() => {
    const mo = new MutationObserver(() => setDark(document.documentElement.dataset.theme === "dark"));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);

  const bookRef = useRef<Workbook | null>(book);
  bookRef.current = book;
  const si = book ? Math.min(book.active, book.sheets.length - 1) : 0;
  const sheet = book?.sheets[si] ?? null;
  const calc = useMemo(() => (book ? new Calc(book) : null), [book]);
  const merges = useMemo(() => mergeMap(sheet ?? blankSheet("")), [sheet]);
  const rect = expandToMerges(selRect(sel), merges.list);
  const cond = useMemo(() => (sheet && calc ? evalCond(sheet, si, calc) : new Map()), [sheet, calc, si]);
  const hidden = useMemo(() => { const h = sheet && calc ? hiddenRows(sheet, si, calc) : new Set<number>(); for (const r of sheet?.hideR ?? []) h.add(r); return h; }, [sheet, calc, si]);
  const hiddenC = useMemo(() => new Set(sheet?.hideC ?? []), [sheet]);
  const invalid = useMemo(() => (sheet && calc ? invalidCells(sheet, si, calc) : new Set<string>()), [sheet, calc, si]);
  const filterHead = useMemo(() => {
    const q = sheet ? filterRange(sheet) : null;
    if (!q || !sheet?.filter) return null;
    const active = new Set(Object.entries(sheet.filter.hide).filter(([, v]) => v.length).map(([k]) => q.c0 + Number(k)));
    return { r: q.r0, c0: q.c0, c1: q.c1, active };
  }, [sheet]);
  const anchorValid = sheet ? validationAt(sheet, sel.anchor[0], sel.anchor[1]) : null;

  /* ───────────── Archivos ───────────── */

  const refresh = useCallback(() => { void store.list().then(setItems); }, []);
  useEffect(() => { refresh(); return onRegistryChange(refresh); }, [refresh]);

  const open = useCallback((b: Workbook) => {
    hist.current = { past: [], future: [] };
    setBook(b); setSel(ORIGIN); setEdit(null); setClip(null); setView("editor");
    requestAnimationFrame(() => gridRef.current?.focus());
  }, []);

  useEffect(() => {
    void (async () => {
      const wanted = takeDocParam();
      const invite = takeRoomParam();
      if (invite) {
        const known = roomDoc("hojas", invite.room);
        const doc = known ? await store.get(known) : null;
        if (doc) { open(doc); return; }
        const b = { ...newBook(tt("Libro compartido"), [blankSheet(tt("Hoja1"))]), collab: { room: invite.room, ...(invite.server ? { server: invite.server } : {}), host: false } };
        await saveBook(b);
        rememberRoom("hojas", invite.room, b.id);
        open(b);
        toast.success(tt("Te has unido al libro compartido"));
        return;
      }
      const inbox = await takeInbox("hojas");
      if (inbox) { try { const b = fromAtelier(inbox); await saveBook(b); open(b); return; } catch (e) { toast.error((e as Error).message); } }
      const list = await store.list();
      const id = wanted ?? list[0]?.id;
      const doc = id ? await store.get(id) : null;
      if (doc) { setBook(doc); if (!menuRequested()) setView((v) => v); }
      else if (!wanted) setView("library");
    })();
  }, [open]);

  const persist = useCallback((b: Workbook) => {
    setSave("saving");
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveBook(b).then(() => setSave("saved"), (e) => { setSave("error"); toast.error(`${tt("Error al guardar:")} ${(e as Error).message}`); });
    }, 700);
  }, []);

  /** Aplica un cambio al libro, con deshacer. */
  const commit = useCallback((next: Workbook, history = true) => {
    bookRef.current = next;
    setBook((prev) => {
      if (prev && history) { hist.current.past.push(prev); if (hist.current.past.length > 200) hist.current.past.shift(); hist.current.future = []; }
      return next;
    });
    const stamped = { ...next, updatedAt: new Date().toISOString() };
    persist(stamped);
  }, [persist]);

  const change = useCallback((f: (s: Sheet) => Sheet) => { const b = bookRef.current; if (b) commit(withSheet(b, Math.min(b.active, b.sheets.length - 1), f)); }, [commit]);

  /* ───────────── Colaboración ───────────── */

  const openRoom = useCollabSession(book?.collab?.room, book?.collab?.server ?? "");
  const collabStatus = useCollabStatus(openRoom);
  const collab = useRef<CajalCollab | null>(null);
  useEffect(() => {
    if (!openRoom) return;
    const c = startCajalCollab(openRoom, !!bookRef.current?.collab?.host, () => bookRef.current, (b) => { bookRef.current = b; setBook(b); persist(b); });
    collab.current = c;
    return () => { c.destroy(); collab.current = null; };
  }, [openRoom, persist]);
  useEffect(() => { if (book) collab.current?.push(book); }, [book]);
  useEffect(() => { if (sheet && openRoom) collab.current?.select(sheet.id, rect); });
  const others = useMemo(() => (sheet ? othersOn(openRoom, sheet.id, si) : []), [openRoom, sheet, si, collabStatus]); // eslint-disable-line react-hooks/exhaustive-deps
  const shareBook = (server: string) => {
    if (!book) return;
    const room = newRoomId();
    commit({ ...book, collab: { room, ...(server ? { server } : {}), host: true } }, false);
    rememberRoom("hojas", room, book.id);
  };
  const stopSharing = () => {
    const room = book?.collab?.room;
    if (!book || !room) return;
    const { collab: _c, ...rest } = book;
    void _c;
    commit(rest as Workbook, false);
    rememberRoom("hojas", room, null);
    void forgetRoom(room);
    setCollabOpen(false);
  };

  const undo = () => { const prev = hist.current.past.pop(); if (!prev || !book) return; hist.current.future.push(book); setBook(prev); persist(prev); };
  const redo = () => { const next = hist.current.future.pop(); if (!next || !book) return; hist.current.past.push(book); setBook(next); persist(next); };

  const create = async (templateId?: string) => {
    const t = TEMPLATES.find((x) => x.id === templateId) ?? TEMPLATES[0];
    const b = newBook(t.title, t.build());
    await saveBook(b);
    open(b);
  };

  const importFile = async (file: File) => {
    try {
      let b: Workbook;
      const base = file.name.replace(/\.[^.]+$/, "");
      if (/\.xlsx$/i.test(file.name)) b = { ...(await importXlsx(await file.arrayBuffer(), base)) };
      else if (isAtelierName(file.name)) {
        const f = await readAtelierFile(file);
        if (f.kind !== "hojas") throw new Error(tt("Este archivo es de otra app de Gremio."));
        b = fromAtelier(f);
        if (await store.exists(b.id)) b = { ...b, id: newBook("", []).id };
      } else b = newBook(base, [sheetFromRows(base.slice(0, 31) || tt("Hoja1"), parseDelimited(await file.text()))]);
      const fresh = { ...newBook(b.title || base, b.sheets), ...(b.id ? { id: b.id } : {}) };
      await saveBook(fresh);
      open(fresh);
      toast.success(tt("Abierto «{0}»", file.name));
    } catch (e) {
      toast.error(`${tt("No se pudo abrir el archivo:")} ${(e as Error).message}`);
    }
  };

  const exportAs = async (type: "xlsx" | "csv" | "gremio") => {
    if (!book) return;
    const name = fileSlug(book.title || "libro");
    if (type === "xlsx") download(await exportXlsx(book), `${name}.xlsx`);
    else if (type === "csv") download(new Blob([exportCsv(book, si)], { type: "text/csv;charset=utf-8" }), `${name}-${fileSlug(sheet!.name)}.csv`);
    else downloadAtelier(toAtelier(book));
  };

  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  /** Imprime con la configuración de página de cada hoja (o solo la hoja activa). */
  const print = (only?: number, setupOverride?: PrintSetup) => {
    if (!book || !calc) return;
    const css = (line?: string) => { if (!line) return ""; const [k, c = "#1E1E1C"] = line.split(" "); const w = k === "thick" ? "2pt" : k === "medium" ? "1.25pt" : k === "double" ? "2.5pt" : "0.6pt"; const st = k === "dashed" ? "dashed" : k === "dotted" ? "dotted" : k === "double" ? "double" : "solid"; return `${w} ${st} ${c}`; };
    const pages = book.sheets.map((s, i) => {
      if (only !== undefined && i !== only) return "";
      const ps: PrintSetup = (i === only && setupOverride) || s.print || {};
      const u = (ps.area && parseRange(ps.area)) || usedRange(s);
      if (!u) return "";
      const r0 = ps.area ? u.r0 : 0, c0 = ps.area ? u.c0 : 0;
      const mm = mergeMap(s), hid = hiddenRows(s, i, calc), cf = evalCond(s, i, calc);
      for (const r of s.hideR ?? []) hid.add(r);
      const hc = new Set(s.hideC ?? []);
      const cols: number[] = []; for (let c = c0; c <= u.c1; c++) if (!hc.has(c)) cols.push(c);
      const row = (r: number) => {
        let h = `<tr style="height:${rowH(s, r)}px">${ps.headings ? `<th>${r + 1}</th>` : ""}`;
        for (const c of cols) {
          const k = key(r, c);
          if (mm.covered.has(k)) continue;
          const cell = s.cells[k];
          const v = calc.value(i, r, c);
          const st = cell?.st, x = cf.get(k), m = mm.at.get(k);
          const bg = x?.bg ?? st?.bg, color = x?.color ?? displayColor(v, st) ?? st?.color;
          const bd = borders(st) ?? {};
          const font = cellFont(st, 1, !!(st?.b || x?.b));
          const styles = [`font:${font}`, st?.i && "font-style:italic", (st?.u || st?.s) && `text-decoration:${[st.u && "underline", st.s && "line-through"].filter(Boolean).join(" ")}`, bg && `background:${bg}`, color && `color:${color}`,
            `text-align:${st?.align ?? (typeof v === "number" ? "right" : "left")}`, `vertical-align:${st?.va === "top" ? "top" : st?.va === "middle" ? "middle" : "bottom"}`, st?.wrap ? "white-space:pre-wrap" : "",
            bd.t && `border-top:${css(bd.t)}`, bd.r && `border-right:${css(bd.r)}`, bd.b && `border-bottom:${css(bd.b)}`, bd.l && `border-left:${css(bd.l)}`].filter(Boolean).join(";");
          const span = m ? `${m.c1 > m.c0 ? ` colspan="${cols.filter((cc) => cc >= m.c0 && cc <= m.c1).length}"` : ""}${m.r1 > m.r0 ? ` rowspan="${m.r1 - m.r0 + 1}"` : ""}` : "";
          h += `<td${span} style="${styles}">${esc(display(v, st))}</td>`;
        }
        return h + "</tr>";
      };
      const repeat = Math.max(0, Math.min(ps.repeat ?? 0, u.r1 - r0 + 1));
      let head = "", body = "";
      for (let r = r0; r <= u.r1; r++) { if (hid.has(r)) continue; if (r < r0 + repeat) head += row(r); else body += row(r); }
      const colgroup = `<colgroup>${ps.headings ? '<col style="width:28px">' : ""}${cols.map((c) => `<col style="width:${colW(s, c)}px">`).join("")}</colgroup>`;
      const heads = ps.headings ? `<tr><th></th>${cols.map((c) => `<th>${colName(c)}</th>`).join("")}</tr>` : "";
      const total = cols.reduce((t, c) => t + colW(s, c), 0) + (ps.headings ? 28 : 0);
      const margin = ps.margins === "narrow" ? 8 : ps.margins === "wide" ? 25 : 15;
      const avail = (ps.landscape ? 297 : 210) - margin * 2;
      const scale = ps.fit && ps.fit !== "none" ? Math.min(1, (avail * 3.78) / total) : 1;
      const cls = `sheet${ps.grid ? " grid" : ""}${ps.center ? " center" : ""}`;
      const name = `p${i}`;
      // encabezado y pie en los márgenes de la página: así se pueden numerar las páginas
      const box = (t?: string) => (t ? `content:${t.split(/(\{(?:página|page|páginas|pages)\})/i).map((x) => (/^\{(página|page)\}$/i.test(x) ? "counter(page)" : /^\{(páginas|pages)\}$/i.test(x) ? "counter(pages)" : x ? `"${x.replace(/[\\"]/g, "\\$&").replace(/</g, "")}"` : "")).filter(Boolean).join(" ")};font:8pt Inter,system-ui,sans-serif;color:#77756C` : "");
      return `<style>@page ${name}{size:A4 ${ps.landscape ? "landscape" : "portrait"};margin:${margin}mm;${ps.header ? `@top-center{${box(ps.header)}}` : ""}${ps.footer ? `@bottom-center{${box(ps.footer)}}` : ""}}</style><section class="${cls}" style="page:${name}"><table style="zoom:${scale.toFixed(3)}">${colgroup}<thead>${heads}${head}</thead><tbody>${body}</tbody></table></section>`;
    }).filter(Boolean).join("");
    if (!pages) { toast.message(tt("No hay nada que imprimir.")); return; }
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0";
    document.body.appendChild(frame);
    const d = frame.contentDocument!;
    d.open();
    d.write(`<!doctype html><html><head><title>${esc(book.title || "")}</title><style>body{font:10pt Inter,system-ui,sans-serif;margin:0;color:#1E1E1C;-webkit-print-color-adjust:exact;print-color-adjust:exact}section{break-after:page}section:last-child{break-after:auto}section.center table{margin:0 auto}table{border-collapse:collapse;table-layout:fixed}td{padding:1px 4px;white-space:nowrap;overflow:hidden}.grid td{outline:0.4pt solid #c8c8c0;outline-offset:-0.2pt}th{font:600 8pt Inter,sans-serif;color:#77756C;background:#F1EFE8;border:0.4pt solid #c8c8c0;padding:1px 4px}.hf{font-size:8pt;color:#77756C;margin:0 0 6px}.hf.ft{margin:6px 0 0}</style></head><body>${pages}</body></html>`);
    d.close();
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
    setTimeout(() => frame.remove(), 2000);
  };

  /* ───────────── Celdas ───────────── */

  const rawAt = (r: number, c: number) => sheet?.cells[key(r, c)]?.v ?? "";
  const styleAt = (r: number, c: number) => sheet?.cells[key(r, c)]?.st;

  const writeCell = (s: Sheet, r: number, c: number, text: string) => {
    const k = key(r, c);
    const prev = s.cells[k];
    const { v, fmt } = parseInput(text, prev?.st);
    const st = fmt && (!prev?.st?.fmt || prev.st.fmt === "general") ? { ...prev?.st, fmt } : prev?.st;
    if (!v && !st) delete s.cells[k];
    else s.cells[k] = st ? { v, st } : { v };
    s.rows = Math.max(s.rows, r + 50);
    s.cols = Math.max(s.cols, c + 5);
  };

  const move = (dr: number, dc: number, extend = false) => {
    if (!sheet) return;
    const sel = selRef.current;
    const base = extend ? sel.focus : sel.anchor;
    let br = base[0], bc = base[1];
    const m0 = merges.at.get(key(br, bc));
    if (m0) { if (dr > 0) br = m0.r1; if (dc > 0) bc = m0.c1; }
    let r = Math.max(0, br + dr), c = Math.max(0, bc + dc);
    while (dr !== 0 && hidden.has(r) && r + dr >= 0) r += dr;
    while (dc !== 0 && hiddenC.has(c) && c + dc >= 0) c += dc;
    if (hiddenC.has(c)) { c = bc; }
    if (hidden.has(r)) { r = br; }
    const cov = merges.covered.get(key(r, c));
    if (cov && !extend) { r = cov.r0; c = cov.c0; }
    const next: Sel = extend ? { anchor: sel.anchor, focus: [r, c] } : { anchor: [r, c], focus: [r, c] };
    setSel(next);
    gridRef.current?.scrollTo(r, c);
  };

  /** Salta al borde del bloque de datos (Ctrl + flecha). */
  const jump = (dr: number, dc: number, extend: boolean) => {
    if (!sheet) return;
    const [r0, c0] = extend ? sel.focus : sel.anchor;
    const has = (r: number, c: number) => !!sheet.cells[key(r, c)]?.v;
    const limR = sheet.rows - 1, limC = sheet.cols - 1;
    let r = r0, c = c0;
    const step = () => { r += dr; c += dc; };
    const inside = () => r >= 0 && c >= 0 && r <= limR && c <= limC;
    const nextHas = () => { const rr = r + dr, cc = c + dc; return rr >= 0 && cc >= 0 && rr <= limR && cc <= limC && has(rr, cc); };
    if (has(r, c) && nextHas()) { while (nextHas()) step(); }
    else { step(); while (inside() && !has(r, c)) step(); if (!inside()) { r = Math.max(0, Math.min(limR, r)); c = Math.max(0, Math.min(limC, c)); } }
    const t: [number, number] = [Math.max(0, r), Math.max(0, c)];
    setSel(extend ? { anchor: sel.anchor, focus: t } : { anchor: t, focus: t });
    gridRef.current?.scrollTo(t[0], t[1]);
  };

  const startEdit = (text: string | null, mode: "enter" | "edit") => {
    if (!sheet) return;
    if (editRef.current !== null && text !== null) { setEdit((e) => (e ?? "") + text); return; }
    const [r, c] = selRef.current.anchor;
    setEdit(text ?? editText(rawAt(r, c), styleAt(r, c)));
    setEditMode(mode);
    pick.current = null;
  };

  const endEdit = (ok: boolean, step?: [number, number]) => {
    const current = editRef.current;
    if (current === null || !book) return;
    const sel = selRef.current;
    const rect = selRect(sel);
    const [r, c] = sel.anchor;
    if (ok) {
      let text = current;
      // Cierra los paréntesis que falten, como Excel
      if (text.startsWith("=")) { const open = (text.match(/\(/g)?.length ?? 0) - (text.match(/\)/g)?.length ?? 0); if (open > 0) text += ")".repeat(open); }
      const val = sheet && validationAt(sheet, r, c);
      if (val && calc && text.trim() && !text.startsWith("=")) {
        const parsed = parseInput(text, styleAt(r, c)).v;
        const value = /^-?\d+(\.\d+)?(e-?\d+)?$/i.test(parsed) ? Number(parsed) : parsed;
        const err = checkValue(val, value, text.trim(), sheet, si, calc);
        if (err && val.strict) { toast.error(err); return; }
        if (err) toast.warning(err);
      }
      if (text !== editText(rawAt(r, c), styleAt(r, c))) change((s) => { writeCell(s, r, c, text); return s; });
    }
    setEdit(null);
    pick.current = null;
    if (step) {
      // Con varias celdas seleccionadas, Intro recorre la selección
      const q = rect;
      if (q.r0 !== q.r1 || q.c0 !== q.c1) {
        let nr = r + step[0], nc = c + step[1];
        if (nr > q.r1) { nr = q.r0; nc = nc + 1 > q.c1 ? q.c0 : nc + 1; } else if (nr < q.r0) nr = q.r1;
        if (nc > q.c1) { nc = q.c0; nr = nr + 1 > q.r1 ? q.r0 : nr + 1; } else if (nc < q.c0) nc = q.c1;
        setSel({ anchor: [nr, nc], focus: sel.focus });
      } else move(step[0], step[1]);
    }
    requestAnimationFrame(() => gridRef.current?.focus());
  };

  /** Inserta una referencia en la fórmula al hacer clic en la cuadrícula. */
  const refPick = (ref: string, replaceLast: boolean) => {
    if (edit === null) return;
    const el = document.activeElement as HTMLTextAreaElement | null;
    const valid = el && (el.classList.contains("cj-editor") || el.classList.contains("cj-fx-input"));
    let start = valid ? el.selectionStart : edit.length, end = valid ? el.selectionEnd : edit.length;
    if (replaceLast && pick.current) ({ start, end } = pick.current);
    else {
      // Si justo antes hay otra referencia recién elegida, se sustituye
      const before = edit.slice(0, start);
      const m = /(\$?[A-Za-z]{1,3}\$?\d+)(:\$?[A-Za-z]{1,3}\$?\d+)?$/.exec(before);
      if (m && pick.current && pick.current.end === start) start = start - m[0].length;
    }
    const next = edit.slice(0, start) + ref + edit.slice(end);
    pick.current = { start, end: start + ref.length };
    setEdit(next);
    setEditMode("edit");
    requestAnimationFrame(() => { const t = document.querySelector<HTMLTextAreaElement>(valid && el.classList.contains("cj-fx-input") ? ".cj-fx-input" : ".cj-editor"); if (t) { t.focus(); t.selectionStart = t.selectionEnd = start + ref.length; } });
  };

  /** Aplica un formato a las celdas seleccionadas. */
  const styleSel = (f: (st: CellStyle) => CellStyle) => {
    change((s) => {
      const q = rect;
      const area = (q.r1 - q.r0 + 1) * (q.c1 - q.c0 + 1);
      const apply = (k: string) => { const cell = s.cells[k]; const st = f({ ...cell?.st }); const clean = Object.fromEntries(Object.entries(st).filter(([, v]) => v !== undefined && v !== false)) as CellStyle; s.cells[k] = Object.keys(clean).length ? { v: cell?.v ?? "", st: clean } : { v: cell?.v ?? "" }; if (!s.cells[k].v && !s.cells[k].st) delete s.cells[k]; };
      if (area > 20000) { for (const k of Object.keys(s.cells)) { const [r, c] = k.split(",").map(Number); if (r >= q.r0 && r <= q.r1 && c >= q.c0 && c <= q.c1) apply(k); } }
      else for (let r = q.r0; r <= q.r1; r++) for (let c = q.c0; c <= q.c1; c++) apply(key(r, c));
      return s;
    });
  };
  const cur = sheet?.cells[key(sel.anchor[0], sel.anchor[1])]?.st ?? {};
  const toggle = (k: "b" | "i" | "u" | "s" | "wrap" | "border") => { const on = !cur[k]; styleSel((st) => ({ ...st, [k]: on || undefined })); };
  const setFmt = (fmt: NumFmt) => styleSel((st) => ({ ...st, fmt: fmt === "general" ? undefined : fmt, dec: undefined }));
  const decimals = (d: number) => {
    const v = calc?.value(si, sel.anchor[0], sel.anchor[1]);
    const shown = typeof v === "number" ? (display(v, cur).split(/[,.]/)[1]?.replace(/\D/g, "").length ?? 0) : 0;
    const base = cur.dec ?? (cur.fmt === "number" || cur.fmt === "currency" ? 2 : cur.fmt === "percent" ? 0 : shown);
    styleSel((st) => ({ ...st, dec: Math.max(0, Math.min(10, base + d)) }));
  };

  const clearSel = (what: "content" | "all" = "content") => change((s) => clearRect(s, rect, what));

  /* ───────────── Formato ampliado ───────────── */

  const setVAlign = (va: "top" | "middle" | "bottom") => styleSel((st) => ({ ...st, va: st.va === va || (va === "bottom" && !st.va) ? undefined : va }));
  const setFontSize = (fs: number) => styleSel((st) => ({ ...st, fs: fs === 10 ? undefined : fs }));
  const setFontFamily = (ff: string) => styleSel((st) => ({ ...st, ff: ff === "sans" ? undefined : (ff as CellStyle["ff"]) }));
  const borderSel = (preset: BorderPreset, line: BorderLine) => change((s) => applyBorders(s, rect, preset, line));
  /** Copiar formato: guarda los estilos de la selección y los aplica al siguiente rango que elijas. */
  const startPainter = (keep: boolean) => {
    if (!sheet) return;
    if (painter) { setPainter(null); return; }
    const st: CellStyle[][] = [];
    for (let r = rect.r0; r <= rect.r1; r++) { const row: CellStyle[] = []; for (let c = rect.c0; c <= rect.c1; c++) row.push({ ...sheet.cells[key(r, c)]?.st }); st.push(row); }
    setPainter({ st, keep });
    toast.message(keep ? tt("Copiar formato activado: elige los rangos. Pulsa Esc para terminar.") : tt("Elige dónde pegar el formato."));
  };
  useEffect(() => {
    if (!painter) return;
    const up = (e: PointerEvent) => {
      if (!(e.target as Element)?.closest?.(".cj-grid")) return;
      requestAnimationFrame(() => {
        const q = expandToMerges(selRect(selRef.current), merges.list);
        const h = painter.st.length, w = painter.st[0]?.length ?? 1;
        change((s) => {
          for (let r = q.r0; r <= Math.max(q.r1, q.r0 + h - 1); r++) for (let c = q.c0; c <= Math.max(q.c1, q.c0 + w - 1); c++) {
            const st = painter.st[(r - q.r0) % h][(c - q.c0) % w];
            const k = key(r, c), cell = s.cells[k];
            const clean = Object.keys(st).length ? st : undefined;
            if (!cell?.v && !clean && !cell?.n) delete s.cells[k]; else s.cells[k] = { ...cell, v: cell?.v ?? "", st: clean };
            if (!clean) delete s.cells[k]?.st;
          }
          return s;
        });
        if (!painter.keep) setPainter(null);
      });
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setPainter(null); };
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerup", up); window.removeEventListener("keydown", esc); };
  });

  /* ───────────── Ocultar filas y columnas ───────────── */

  const hideAxis = (axis: "r" | "c") => change((s) => {
    const [a, b] = axis === "r" ? [rect.r0, rect.r1] : [rect.c0, rect.c1];
    const prop = axis === "r" ? "hideR" : "hideC";
    const set = new Set(s[prop] ?? []);
    for (let i = a; i <= b; i++) set.add(i);
    s[prop] = [...set].sort((x, y) => x - y);
    return s;
  });
  const unhideAxis = (axis: "r" | "c", all = false) => change((s) => {
    const prop = axis === "r" ? "hideR" : "hideC";
    const list = s[prop] ?? [];
    let [a, b] = axis === "r" ? [rect.r0, rect.r1] : [rect.c0, rect.c1];
    if (!all && !list.some((i) => i >= a && i <= b)) {
      // sin ocultas dentro de la selección, se muestran las que la tocan por arriba o por la izquierda
      const set = new Set(list);
      while (set.has(a - 1)) a--;
      while (set.has(b + 1)) b++;
    }
    const rest = all ? [] : list.filter((i) => i < a || i > b);
    if (rest.length) s[prop] = rest; else delete s[prop];
    return s;
  });
  const hiddenInSel = (axis: "r" | "c") => { const list = (axis === "r" ? sheet?.hideR : sheet?.hideC) ?? []; const [a, b] = axis === "r" ? [rect.r0, rect.r1] : [rect.c0, rect.c1]; return list.some((i) => i >= a - 1 && i <= b + 1); };

  /* ───────────── Notas, colores de pestaña y nombres ───────────── */

  const noteAt = (r: number, c: number) => sheet?.cells[key(r, c)]?.n ?? "";
  const saveNote = (text: string) => {
    const [r, c] = sel.anchor;
    change((s) => { const k = key(r, c); const cell = s.cells[k]; const n = text.trim(); if (n) s.cells[k] = { ...cell, v: cell?.v ?? "", n }; else if (cell) { delete cell.n; if (!cell.v && !cell.st) delete s.cells[k]; } return s; });
  };
  const setTabColor = (i: number, color?: string) => { if (book) commit(withSheet(book, i, (s) => { if (color) s.tab = color; else delete s.tab; return s; })); };
  const setNames = (names: Record<string, string>) => { if (book) commit({ ...book, names: Object.keys(names).length ? names : undefined }); };
  const nameRange = (n: string): { si: number; q: { r0: number; c0: number; r1: number; c1: number } } | null => {
    const ref = Object.entries(book?.names ?? {}).find(([k]) => k.toLowerCase() === n.toLowerCase())?.[1];
    if (!ref || !book) return null;
    const m = /^=?(?:'?([^'!]+)'?!)?(.+)$/.exec(ref.trim());
    const q = m && parseRange(m[2].replace(/\$/g, ""));
    if (!q) return null;
    const idx = m[1] ? book.sheets.findIndex((x) => x.name.toLowerCase() === m[1].toLowerCase()) : si;
    return idx < 0 ? null : { si: idx, q };
  };

  /* ───────────── Herramientas de datos ───────────── */

  /** Rango de trabajo: la selección o, si es una sola celda, la región de datos que la rodea. */
  const dataRange = () => { if (!sheet) return rect; return rect.r0 === rect.r1 && rect.c0 === rect.c1 ? currentRegion(sheet, rect.r0, rect.c0) : rect; };
  const looksHeader = (q: { r0: number; c0: number; r1: number; c1: number }) => !!calc && q.r1 > q.r0 && Array.from({ length: q.c1 - q.c0 + 1 }, (_, i) => q.c0 + i).every((c) => { const v = calc.value(si, q.r0, c); return typeof v === "string" && v !== ""; });
  const headerTexts = (q: { r0: number; c0: number; c1: number }) => Array.from({ length: q.c1 - q.c0 + 1 }, (_, i) => String(calc?.value(si, q.r0, q.c0 + i) ?? ""));
  const multiSort = (keys: SortKey[], header: boolean) => { if (!calc) return; const q = dataRange(); change((s) => sortRectBy(s, q, keys, calc, si, header)); setSel({ anchor: [q.r0, q.c0], focus: [q.r1, q.c1] }); };
  const dedupe = (cols: number[], header: boolean) => {
    if (!calc || !book) return;
    const q = dataRange();
    let n = 0;
    change((s) => { n = dedupeRect(s, q, cols, calc, si, header); return s; });
    toast.success(n ? tt("Se han quitado {0} filas repetidas.", n) : tt("No había filas repetidas."));
  };
  const splitText = (sep: string) => {
    if (!sheet || !calc) return;
    const q = rect;
    const parts = new Map<number, string[]>();
    let width = 1;
    for (let r = q.r0; r <= q.r1; r++) { const raw = rawAt(r, q.c0); if (!raw || raw.startsWith("=")) continue; const p = raw.split(sep).map((x) => x.trim()); parts.set(r, p); width = Math.max(width, p.length); }
    if (!parts.size) { toast.message(tt("Selecciona una columna con texto para dividirlo.")); return; }
    const busy = [...parts.keys()].some((r) => Array.from({ length: width - 1 }, (_, i) => q.c0 + 1 + i).some((c) => !!rawAt(r, c)));
    if (busy && !window.confirm(tt("Hay datos en las columnas de la derecha y se sobrescribirán. ¿Continuar?"))) return;
    change((s) => { for (const [r, p] of parts) p.forEach((v, j) => writeCell(s, r, q.c0 + j, v)); return s; });
    setSel({ anchor: [q.r0, q.c0], focus: [q.r1, q.c0 + width - 1] });
  };

  /* ───────────── Configurar página ───────────── */

  const savePrint = (ps: PrintSetup) => change((s) => { const clean = Object.fromEntries(Object.entries(ps).filter(([, v]) => v !== undefined && v !== false && v !== "" && v !== 0 && v !== "none" && v !== "normal")) as PrintSetup; if (Object.keys(clean).length) s.print = clean; else delete s.print; return s; });

  /* ───────────── Portapapeles ───────────── */

  const onCopy = (e: ClipboardEvent, cut: boolean) => {
    if (!sheet || !calc || edit !== null) return;
    e.preventDefault();
    const q = rect;
    const c = copyRect(sheet, q);
    const rowsText: string[] = [];
    let html = "<table>";
    for (let r = q.r0; r <= q.r1; r++) {
      const t: string[] = [];
      html += "<tr>";
      for (let cc = q.c0; cc <= q.c1; cc++) {
        const v = calc.value(si, r, cc);
        const st = sheet.cells[key(r, cc)]?.st;
        const s = display(v, st);
        t.push(/[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
        html += `<td${st?.b ? ' style="font-weight:bold"' : ""}>${s.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</td>`;
      }
      rowsText.push(t.join("\t"));
      html += "</tr>";
    }
    html += "</table>";
    const text = rowsText.join("\n");
    e.clipboardData?.setData("text/plain", text);
    e.clipboardData?.setData("text/html", html);
    setClip({ ...c, cut, sheet: si, text });
  };

  const onPaste = (e: ClipboardEvent) => {
    if (!sheet || edit !== null || !book) return;
    e.preventDefault();
    const text = e.clipboardData?.getData("text/plain") ?? "";
    pasteText(text);
  };

  const pasteText = (text: string, mode: "all" | "values" | "formats" = "all") => {
    if (!book || !sheet) return;
    const q = rect;
    if (clip && text.replace(/\r/g, "") === clip.text) {
      let next = withSheet(book, si, (s) => pasteClip(s, clip, q, mode, calc ?? undefined, si));
      if (clip.cut && (clip.sheet !== si || clip.origin[0] !== q.r0 || clip.origin[1] !== q.c0)) {
        const from = { r0: clip.origin[0], c0: clip.origin[1], r1: clip.origin[0] + clip.rows - 1, c1: clip.origin[1] + clip.cols - 1 };
        next = withSheet(next, clip.sheet ?? si, (s) => {
          for (let r = from.r0; r <= from.r1; r++) for (let c = from.c0; c <= from.c1; c++) {
            const inside = (clip.sheet ?? si) === si && r >= q.r0 && r < q.r0 + clip.rows && c >= q.c0 && c < q.c0 + clip.cols;
            if (!inside) delete s.cells[key(r, c)];
          }
          if ((clip.sheet ?? si) !== si || clip.origin[0] !== q.r0 || clip.origin[1] !== q.c0) s.merges = (s.merges ?? []).filter((m) => { const mq = parseRange(m); if (!mq) return true; const inSrc = mq.r0 >= from.r0 && mq.r1 <= from.r1 && mq.c0 >= from.c0 && mq.c1 <= from.c1; const inDst = (clip.sheet ?? si) === si && mq.r0 >= q.r0 && mq.r1 < q.r0 + clip.rows && mq.c0 >= q.c0 && mq.c1 < q.c0 + clip.cols; return !inSrc || inDst; });
          return s;
        });
        setClip(null);
      }
      commit(next);
      setSel({ anchor: [q.r0, q.c0], focus: [q.r0 + Math.max(clip.rows, q.r1 - q.r0 + 1) - 1, q.c0 + Math.max(clip.cols, q.c1 - q.c0 + 1) - 1] });
      return;
    }
    const rows = parseDelimited(text.includes("\t") || !text.includes(";") ? text.replace(/\r?\n$/, "") : text.replace(/\r?\n$/, ""));
    if (!rows.length) return;
    change((s) => { rows.forEach((row, i) => row.forEach((v, j) => writeCell(s, q.r0 + i, q.c0 + j, v))); return s; });
    setSel({ anchor: [q.r0, q.c0], focus: [q.r0 + rows.length - 1, q.c0 + Math.max(...rows.map((r) => r.length)) - 1] });
  };

  const clipboardAction = async (what: "copy" | "cut" | "paste" | "values") => {
    gridRef.current?.focus();
    if (what === "paste" || what === "values") {
      try { const t = await navigator.clipboard.readText(); pasteText(t, what === "values" ? "values" : "all"); }
      catch { toast(tt("Usa {0}V para pegar", mod)); }
      return;
    }
    if (!document.execCommand(what)) toast(tt("Usa {0}C para copiar", mod));
  };

  /* ───────────── Filas, columnas, hojas ───────────── */

  const insert = (axis: "r" | "c", after: boolean) => {
    if (!book) return;
    const q = rect;
    const n = axis === "r" ? q.r1 - q.r0 + 1 : q.c1 - q.c0 + 1;
    const at = axis === "r" ? (after ? q.r1 + 1 : q.r0) : (after ? q.c1 + 1 : q.c0);
    commit(shiftAxis(book, si, axis, at, Math.min(n, 1000)));
    if (!after) setSel({ anchor: sel.anchor, focus: sel.focus });
  };
  const remove = (axis: "r" | "c") => {
    if (!book) return;
    const q = rect;
    const n = axis === "r" ? q.r1 - q.r0 + 1 : q.c1 - q.c0 + 1;
    commit(shiftAxis(book, si, axis, axis === "r" ? q.r0 : q.c0, -n));
    const a: [number, number] = [q.r0, q.c0];
    setSel({ anchor: a, focus: a });
  };

  const sort = (asc: boolean) => {
    if (!sheet || !calc) return;
    let q = rect;
    if (q.r0 === q.r1 && q.c0 === q.c1) { const u = usedRange(sheet); if (!u) return; q = u; }
    const used = usedRange(sheet);
    if (used) q = { ...q, r1: Math.min(q.r1, used.r1), c1: Math.min(q.c1, used.c1) };
    // Si la primera fila parece una cabecera (texto sobre números), no se ordena
    const header = q.r1 > q.r0 && typeof calc.value(si, q.r0, sel.anchor[1]) === "string" && typeof calc.value(si, q.r0 + 1, sel.anchor[1]) === "number";
    change((s) => sortRect(s, q, sel.anchor[1], asc, calc, si, header));
  };

  const fillDir = (dir: "down" | "right") => {
    const q = rect;
    if (dir === "down" && q.r1 > q.r0) change((s) => fill(s, { ...q, r1: q.r0 }, q));
    if (dir === "right" && q.c1 > q.c0) change((s) => fill(s, { ...q, c1: q.c0 }, q));
  };

  /** Σ: suma el bloque de números de encima (o de la izquierda). */
  const autosum = (fn = "SUMA") => {
    if (!sheet || !calc) return;
    const [r, c] = sel.anchor;
    const q = rect;
    if (q.r1 > q.r0 || q.c1 > q.c0) {
      // con un rango elegido, el total va debajo de cada columna
      change((s) => { for (let cc = q.c0; cc <= q.c1; cc++) writeCell(s, q.r1 + 1, cc, `=${fn}(${addr(q.r0, cc)}:${addr(q.r1, cc)})`); return s; });
      return;
    }
    const isNum = (rr: number, cc: number) => typeof calc.value(si, rr, cc) === "number";
    let r0 = r - 1;
    while (r0 >= 0 && !isNum(r0, c) && r0 > r - 2) r0--;
    let top = r0;
    while (top > 0 && isNum(top - 1, c)) top--;
    let range = r0 >= 0 && isNum(r0, c) ? `${addr(top, c)}:${addr(r0, c)}` : "";
    if (!range) { let c0 = c - 1; while (c0 >= 0 && isNum(r, c0)) c0--; if (c0 < c - 1) range = `${addr(r, c0 + 1)}:${addr(r, c - 1)}`; }
    setEdit(`=${fn}(${range})`);
    setEditMode("edit");
  };

  const setFreeze = (r: number, c: number) => change((s) => ({ ...s, freezeR: r || undefined, freezeC: c || undefined }));

  const addSheet = () => {
    if (!book) return;
    let n = book.sheets.length + 1;
    while (book.sheets.some((s) => s.name.toLowerCase() === tt("Hoja{0}", n).toLowerCase())) n++;
    commit({ ...book, sheets: [...book.sheets, blankSheet(tt("Hoja{0}", n))], active: book.sheets.length });
    setSel(ORIGIN);
  };
  const renameSheet = (i: number, name: string) => {
    if (!book) return;
    const clean = name.replace(/[[\]:*?/\\]/g, "").trim().slice(0, 31);
    setRenaming(null);
    if (!clean || clean === book.sheets[i].name) return;
    if (book.sheets.some((s, j) => j !== i && s.name.toLowerCase() === clean.toLowerCase())) { toast.error(tt("Ya hay una hoja con ese nombre.")); return; }
    const from = book.sheets[i].name;
    commit({ ...book, sheets: book.sheets.map((s, j) => {
      const cells = Object.fromEntries(Object.entries(s.cells).map(([k, cell]) => [k, cell.v.startsWith("=") ? { ...cell, v: renameSheetRefs(cell.v, from, clean) } : cell]));
      return { ...s, cells, name: j === i ? clean : s.name };
    }) });
  };
  const deleteSheet = (i: number) => {
    if (!book || book.sheets.length < 2) return;
    if (!window.confirm(tt("¿Eliminar la hoja «{0}»?", book.sheets[i].name))) return;
    const sheets = book.sheets.filter((_, j) => j !== i);
    commit({ ...book, sheets, active: Math.max(0, Math.min(book.active, sheets.length - 1)) });
  };
  const duplicateSheet = (i: number) => {
    if (!book) return;
    const s = cloneSheet(book.sheets[i]);
    let name = `${s.name} (2)`, n = 2;
    while (book.sheets.some((x) => x.name.toLowerCase() === name.toLowerCase())) name = `${s.name} (${++n})`;
    const sheets = [...book.sheets];
    sheets.splice(i + 1, 0, { ...s, id: newSheetId(), name: name.slice(0, 31) });
    commit({ ...book, sheets, active: i + 1 });
  };
  const moveSheet = (i: number, d: number) => {
    if (!book || i + d < 0 || i + d >= book.sheets.length) return;
    const sheets = [...book.sheets];
    [sheets[i], sheets[i + d]] = [sheets[i + d], sheets[i]];
    commit({ ...book, sheets, active: i + d });
  };
  const selectSheet = (i: number) => {
    setChartSel(null); setChartPanel(false);
    if (!book) return;
    if (edit !== null && edit.startsWith("=")) {
      // al escribir una fórmula se puede cambiar de hoja para elegir una referencia
      setBook({ ...book, active: i });
      return;
    }
    if (edit !== null) endEdit(true);
    setBook({ ...book, active: i });
    setSel(ORIGIN);
    requestAnimationFrame(() => gridRef.current?.focus());
  };

  /* ───────────── Teclado ───────────── */

  const onKey = (e: React.KeyboardEvent): boolean => {
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key;
    if (chartSel && editRef.current === null) {
      if (k === "Delete" || k === "Backspace") { deleteChart(chartSel); return true; }
      if (k === "Escape") { setChartSel(null); setChartPanel(false); return true; }
    }
    if (editRef.current !== null) {
      if (k === "Enter") { endEdit(true, [e.shiftKey ? -1 : 1, 0]); return true; }
      if (k === "Tab") { endEdit(true, [0, e.shiftKey ? -1 : 1]); return true; }
      if (k === "Escape") { endEdit(false); return true; }
      if (k === "Backspace") { setEdit((v) => (v ?? "").slice(0, -1)); return true; }
      if (k.startsWith("Arrow") && editMode === "enter") { endEdit(true, k === "ArrowUp" ? [-1, 0] : k === "ArrowDown" ? [1, 0] : k === "ArrowLeft" ? [0, -1] : [0, 1]); return true; }
      return false;
    }
    if (ctrl) {
      const lk = k.toLowerCase();
      if (lk === "z" && !e.shiftKey) { undo(); return true; }
      if (lk === "y" || (lk === "z" && e.shiftKey)) { redo(); return true; }
      if (lk === "b") { toggle("b"); return true; }
      if (lk === "i") { toggle("i"); return true; }
      if (lk === "u") { toggle("u"); return true; }
      if (k === "1") { setDlg("format"); return true; }
      if (k === ";") { const d = new Date(); startEdit(`${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`, "edit"); return true; }
      if (e.shiftKey && (k === "$" || k === "4")) { setFmt("currency"); return true; }
      if (e.shiftKey && (k === "%" || k === "5")) { setFmt("percent"); return true; }
      if (lk === "a") { setSel({ anchor: [0, 0], focus: [(sheet?.rows ?? 1) - 1, (sheet?.cols ?? 1) - 1] }); return true; }
      if (lk === "d") { fillDir("down"); return true; }
      if (lk === "r") { fillDir("right"); return true; }
      if (k === "Home") { setSel(ORIGIN); gridRef.current?.scrollTo(0, 0); return true; }
      if (k === "End") { const u = sheet && usedRange(sheet); if (u) { setSel({ anchor: [u.r1, u.c1], focus: [u.r1, u.c1] }); gridRef.current?.scrollTo(u.r1, u.c1); } return true; }
      if (k.startsWith("Arrow")) { jump(k === "ArrowUp" ? -1 : k === "ArrowDown" ? 1 : 0, k === "ArrowLeft" ? -1 : k === "ArrowRight" ? 1 : 0, e.shiftKey); return true; }
      if (k === "Enter" || k === "PageDown" || k === "PageUp") {
        if (k === "PageDown" && book) { selectSheet(Math.min(book.sheets.length - 1, si + 1)); return true; }
        if (k === "PageUp" && book) { selectSheet(Math.max(0, si - 1)); return true; }
      }
      if (k === "=" && e.altKey) { autosum(); return true; }
      return false;
    }
    if (e.altKey && k === "=") { autosum(); return true; }
    switch (k) {
      case "ArrowUp": move(-1, 0, e.shiftKey); return true;
      case "ArrowDown": move(1, 0, e.shiftKey); return true;
      case "ArrowLeft": move(0, -1, e.shiftKey); return true;
      case "ArrowRight": move(0, 1, e.shiftKey); return true;
      case "Tab": move(0, e.shiftKey ? -1 : 1); return true;
      case "Enter": {
        const q = rect;
        if (q.r0 !== q.r1 || q.c0 !== q.c1) { setEdit(""); endEditMove(e.shiftKey ? -1 : 1); return true; }
        move(e.shiftKey ? -1 : 1, 0); return true;
      }
      case "Home": move(0, -sel.anchor[1]); return true;
      case "PageDown": move(20, 0, e.shiftKey); return true;
      case "PageUp": move(-20, 0, e.shiftKey); return true;
      case "F2": if (e.shiftKey) setDlg("note"); else startEdit(null, "edit"); return true;
      case "F3": if (e.shiftKey) { setDlg("functions"); return true; } return false;
      case "?": setDlg("keys"); return true;
      case "Delete": case "Backspace": clearSel(); return true;
      case "Escape": setClip(null); setPainter(null); return true;
    }
    return false;
  };
  /** Intro con varias celdas elegidas: recorre la selección sin editar. */
  const endEditMove = (d: number) => {
    const q = rect;
    let [r, c] = sel.anchor;
    r += d;
    if (r > q.r1) { r = q.r0; c = c + 1 > q.c1 ? q.c0 : c + 1; } else if (r < q.r0) { r = q.r1; c = c - 1 < q.c0 ? q.c1 : c - 1; }
    setEdit(null);
    setSel({ anchor: [r, c], focus: sel.focus });
  };

  /* ───────────── Menú contextual ───────────── */

  const contextItems = (): CtxItem[] => [
    { label: tt("Cortar"), sc: `${mod}X`, run: () => void clipboardAction("cut") },
    { label: tt("Copiar"), sc: `${mod}C`, run: () => void clipboardAction("copy") },
    { label: tt("Pegar"), sc: `${mod}V`, run: () => void clipboardAction("paste") },
    { label: tt("Pegar solo valores"), run: () => void clipboardAction("values") },
    "-",
    { label: tt("Insertar fila encima"), run: () => insert("r", false) },
    { label: tt("Insertar fila debajo"), run: () => insert("r", true) },
    { label: tt("Insertar columna a la izquierda"), run: () => insert("c", false) },
    { label: tt("Insertar columna a la derecha"), run: () => insert("c", true) },
    "-",
    { label: rect.r1 > rect.r0 ? tt("Eliminar filas {0}–{1}", rect.r0 + 1, rect.r1 + 1) : tt("Eliminar fila {0}", rect.r0 + 1), run: () => remove("r"), danger: true },
    { label: rect.c1 > rect.c0 ? tt("Eliminar columnas {0}–{1}", addr(0, rect.c0).replace(/\d+/, ""), addr(0, rect.c1).replace(/\d+/, "")) : tt("Eliminar columna {0}", addr(0, rect.c0).replace(/\d+/, "")), run: () => remove("c"), danger: true },
    "-",
    { label: tt("Ocultar filas"), run: () => hideAxis("r") },
    { label: tt("Ocultar columnas"), run: () => hideAxis("c") },
    ...(hiddenInSel("r") ? [{ label: tt("Mostrar filas"), run: () => unhideAxis("r") }] : []),
    ...(hiddenInSel("c") ? [{ label: tt("Mostrar columnas"), run: () => unhideAxis("c") }] : []),
    "-",
    { label: tt("Ordenar de A a Z"), run: () => sort(true) },
    { label: tt("Ordenar de Z a A"), run: () => sort(false) },
    "-",
    { label: noteAt(sel.anchor[0], sel.anchor[1]) ? tt("Editar nota") : tt("Insertar nota"), sc: "Mayús+F2", run: () => setDlg("note") },
    ...(noteAt(sel.anchor[0], sel.anchor[1]) ? [{ label: tt("Eliminar nota"), run: () => saveNote("") }] : []),
    { label: tt("Formato de número…"), sc: `${mod}1`, run: () => setDlg("format") },
    "-",
    { label: tt("Borrar contenido"), sc: "Supr", run: () => clearSel() },
    { label: tt("Borrar formato y contenido"), run: () => clearSel("all") },
  ];
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => { const t = e.target as Element; if (!t?.closest?.(".cj-menu") && !t?.closest?.(".cj-grid")) setMenu(null); };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [menu]);
  useEffect(() => {
    if (!ctx) return;
    const close = (e: Event) => { if (!(e.target as Element)?.closest?.(".cj-ctx")) setCtx(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setCtx(null); };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("keydown", esc); };
  }, [ctx]);

  /* ───────────── Combinar, filtros, formato condicional y validación ───────────── */

  const intersects = (a: { r0: number; c0: number; r1: number; c1: number }, b: typeof a) => !(a.r1 < b.r0 || a.r0 > b.r1 || a.c1 < b.c0 || a.c0 > b.c1);
  const mergeSel = (mode: "center" | "all" | "across") => {
    if (!sheet || !calc) return;
    const q = rect;
    if (q.r0 === q.r1 && q.c0 === q.c1) { toast.message(tt("Selecciona dos o más celdas para combinarlas.")); return; }
    const lost: string[] = [];
    for (let r = q.r0; r <= q.r1; r++) for (let c = q.c0; c <= q.c1; c++) {
      const keep = mode === "across" ? c === q.c0 : r === q.r0 && c === q.c0;
      if (!keep && sheet.cells[key(r, c)]?.v) lost.push(addr(r, c));
    }
    if (lost.length && !window.confirm(tt("Al combinar solo se conserva el valor de la celda superior izquierda. Se borrará el contenido de {0}. ¿Continuar?", lost.slice(0, 4).join(", ") + (lost.length > 4 ? "…" : "")))) return;
    change((s) => {
      for (let r = q.r0; r <= q.r1; r++) for (let c = q.c0; c <= q.c1; c++) {
        const keep = mode === "across" ? c === q.c0 : r === q.r0 && c === q.c0;
        const k = key(r, c);
        if (!keep && s.cells[k]) { if (s.cells[k].st) s.cells[k] = { v: "", st: s.cells[k].st }; else delete s.cells[k]; }
      }
      const rest = (s.merges ?? []).filter((m) => { const mq = parseRange(m); return !mq || !intersects(mq, q); });
      const added = mode === "across" ? Array.from({ length: q.r1 - q.r0 + 1 }, (_, i) => rectAddr({ r0: q.r0 + i, c0: q.c0, r1: q.r0 + i, c1: q.c1 })) : [rectAddr(q)];
      s.merges = [...rest, ...(q.c1 > q.c0 || mode !== "across" ? added : [])];
      if (mode !== "all") for (const m of mode === "across" ? added.map((a) => parseRange(a)!) : [q]) { const k = key(m.r0, m.c0); s.cells[k] = { v: s.cells[k]?.v ?? "", st: { ...s.cells[k]?.st, align: "center" } }; }
      return s;
    });
    setSel({ anchor: [q.r0, q.c0], focus: [q.r1, q.c1] });
  };
  const unmergeSel = () => change((s) => { s.merges = (s.merges ?? []).filter((m) => { const mq = parseRange(m); return !mq || !intersects(mq, rect); }); return s; });
  const selHasMerge = merges.list.some((m) => intersects(m, rect));

  const toggleFilter = () => {
    if (!sheet) return;
    if (sheet.filter) { change((s) => { delete s.filter; return s; }); return; }
    let q = rect;
    if (q.r0 === q.r1) {
      q = currentRegion(sheet, q.r0, q.c0);
      // un título combinado encima de la tabla no es la cabecera
      while (q.r0 < q.r1 && merges.list.some((m) => m.r0 === q.r0 && m.c1 > m.c0) && q.r0 < rect.r0) q = { ...q, r0: q.r0 + 1 };
    }
    if (q.r0 === q.r1) { toast.message(tt("Selecciona una tabla con una fila de cabecera para filtrarla.")); return; }
    change((s) => ({ ...s, filter: { range: rectAddr(q), hide: {} } }));
  };
  const setColumnFilter = (c: number, hide: string[]) => change((s) => {
    if (!s.filter) return s;
    const q = parseRange(s.filter.range)!;
    const h = { ...s.filter.hide };
    if (hide.length) h[c - q.c0] = hide; else delete h[c - q.c0];
    s.filter = { ...s.filter, hide: h };
    return s;
  });
  const sortFilterColumn = (c: number, asc: boolean) => {
    if (!sheet || !calc) return;
    const q = filterRange(sheet);
    if (!q) return;
    change((s) => sortRect(s, { ...q, r0: q.r0 + 1 }, c, asc, calc, si, false));
  };
  const clearFilters = () => change((s) => { if (s.filter) s.filter = { ...s.filter, hide: {} }; return s; });

  const setRules = (rules: CondRule[]) => change((s) => { if (rules.length) s.cond = rules; else delete s.cond; return s; });
  const saveValidation = (v: Validation) => change((s) => {
    const q = parseRange(v.range)!;
    const rest = (s.valid ?? []).filter((x) => x.id !== v.id && !(parseRange(x.range) && rectAddr(parseRange(x.range)!) === rectAddr(q)));
    s.valid = [...rest, v];
    return s;
  });
  const removeValidation = () => { change((s) => { const v = s.valid?.filter((x) => { const q = parseRange(x.range); return !q || !intersects(q, rect); }); if (v?.length) s.valid = v; else delete s.valid; return s; }); setPanel(null); };
  const selValidation = sheet?.valid?.find((x) => { const q = parseRange(x.range); return q && intersects(q, rect); }) ?? null;
  const openPanel = (p: "cond" | "valid") => { setChartPanel(false); setPanel(p); };

  /* ───────────── Gráficos ───────────── */

  const insertChart = (type: ChartType = "column") => {
    if (!sheet) return;
    let q = rect;
    if (q.r0 === q.r1 && q.c0 === q.c1) {
      q = currentRegion(sheet, q.r0, q.c0);
      // con la región automática se dejan fuera la fila y la columna de totales
      const isTotal = (r: number, c: number) => /^(total|totales|suma|sum)\b/i.test(String(calc?.value(si, r, c) ?? "").trim());
      if (q.r1 - q.r0 > 1 && isTotal(q.r1, q.c0)) q = { ...q, r1: q.r1 - 1 };
      if (q.c1 - q.c0 > 1 && isTotal(q.r0, q.c1)) q = { ...q, c1: q.c1 - 1 };
    }
    if (q.r0 === q.r1 && q.c0 === q.c1) { toast.message(tt("Selecciona los datos que quieres representar.")); return; }
    let x = 0, y = 0;
    const lastCol = Math.max(q.c1, currentRegion(sheet, q.r0, q.c0).c1);
    for (let c = 0; c <= lastCol; c++) x += colW(sheet, c);
    for (let r = 0; r < q.r0; r++) y += rowH(sheet, r);
    const chart: Chart = { id: newChartId(), type, range: rectAddr(q), x: x + 24, y, w: 480, h: 300 };
    change((s) => ({ ...s, charts: [...(s.charts ?? []), chart] }));
    setChartSel(chart.id); setPanel(null); setChartPanel(true);
  };
  const updateChart = (c: Chart) => change((s) => ({ ...s, charts: (s.charts ?? []).map((x) => (x.id === c.id ? c : x)) }));
  const deleteChart = (id: string) => { change((s) => ({ ...s, charts: (s.charts ?? []).filter((x) => x.id !== id) })); setChartSel(null); setChartPanel(false); requestAnimationFrame(() => gridRef.current?.focus()); };
  const activeChart = chartSel ? sheet?.charts?.find((c) => c.id === chartSel) ?? null : null;
  const chartFmt = (v: number) => display(v, { dec: Number.isInteger(v) ? 0 : 2 });

  /* ───────────── Buscar ───────────── */

  const findGo = (h: FindHit) => {
    const b = bookRef.current;
    if (!b) return;
    if (b.active !== h.si) { const nb = { ...b, active: h.si }; bookRef.current = nb; setBook(nb); }
    setSel({ anchor: [h.r, h.c], focus: [h.r, h.c] });
    requestAnimationFrame(() => gridRef.current?.scrollTo(h.r, h.c));
  };
  const findReplace = (edits: (FindHit & { text: string })[]) => {
    const b = bookRef.current;
    if (!b) return;
    const sheets = b.sheets.map((s, i) => (edits.some((e) => e.si === i) ? cloneSheet(s) : s));
    for (const e of edits) writeCell(sheets[e.si], e.r, e.c, e.text);
    commit({ ...b, sheets });
  };

  /* ───────────── Menús ───────────── */

  const menus: MenuDef[] = [
    { title: tt("Archivo"), items: [
      { sub: tt("Nuevo"), items: TEMPLATES.map((t) => ({ label: t.name, run: () => void create(t.id) })) },
      { label: tt("Mis hojas…"), run: () => setView("library") },
      { label: tt("Abrir XLSX, CSV o .gremio…"), sc: `${mod}O`, run: () => fileRef.current?.click() },
      "-",
      { sub: tt("Descargar"), items: [
        { label: tt("Excel (.xlsx)"), run: () => void exportAs("xlsx") },
        { label: tt("CSV de esta hoja (.csv)"), run: () => void exportAs("csv") },
        { label: tt("Gremio (.gremio)"), run: () => void exportAs("gremio") },
      ] },
      { label: tt("Colaborar…"), run: () => setCollabOpen(true) },
      "-",
      { label: tt("Configurar página…"), run: () => setDlg("setup") },
      { label: tt("Imprimir…"), sc: `${mod}P`, run: () => print() },
    ] },
    { title: tt("Edición"), items: [
      { label: tt("Deshacer"), sc: `${mod}Z`, run: undo, disabled: !hist.current.past.length },
      { label: tt("Rehacer"), sc: `${mod}Y`, run: redo, disabled: !hist.current.future.length },
      "-",
      { label: tt("Cortar"), sc: `${mod}X`, run: () => void clipboardAction("cut") },
      { label: tt("Copiar"), sc: `${mod}C`, run: () => void clipboardAction("copy") },
      { label: tt("Pegar"), sc: `${mod}V`, run: () => void clipboardAction("paste") },
      { label: tt("Pegar solo valores"), run: () => void clipboardAction("values") },
      "-",
      { label: tt("Rellenar hacia abajo"), sc: `${mod}D`, run: () => fillDir("down") },
      { label: tt("Rellenar a la derecha"), sc: `${mod}R`, run: () => fillDir("right") },
      { label: tt("Borrar contenido"), sc: "Supr", run: () => clearSel() },
      "-",
      { label: tt("Buscar…"), sc: `${mod}F`, run: () => setFind("find") },
      { label: tt("Buscar y reemplazar…"), sc: `${mod}H`, run: () => setFind("replace") },
      { label: tt("Seleccionar todo"), sc: `${mod}A`, run: () => setSel({ anchor: [0, 0], focus: [(sheet?.rows ?? 1) - 1, (sheet?.cols ?? 1) - 1] }) },
    ] },
    { title: tt("Ver"), items: [
      { label: tt("Líneas de cuadrícula"), checked: grid, run: () => setGrid(!grid) },
      "-",
      { label: tt("Inmovilizar la primera fila"), checked: sheet?.freezeR === 1 && !sheet?.freezeC, run: () => setFreeze(1, 0) },
      { label: tt("Inmovilizar la primera columna"), checked: !sheet?.freezeR && sheet?.freezeC === 1, run: () => setFreeze(0, 1) },
      { label: tt("Inmovilizar hasta la celda activa"), run: () => setFreeze(sel.anchor[0], sel.anchor[1]) },
      { label: tt("Movilizar paneles"), disabled: !sheet?.freezeR && !sheet?.freezeC, run: () => setFreeze(0, 0) },
      "-",
      { label: tt("Acercar"), run: () => setZoom((z) => Math.min(200, z + 10)) },
      { label: tt("Alejar"), run: () => setZoom((z) => Math.max(50, z - 10)) },
      { label: tt("Tamaño real"), run: () => setZoom(100) },
      "-",
      { label: tt("Atajos de teclado"), sc: "?", run: () => setDlg("keys") },
    ] },
    { title: tt("Insertar"), items: [
      { label: tt("Fila encima"), run: () => insert("r", false) },
      { label: tt("Fila debajo"), run: () => insert("r", true) },
      { label: tt("Columna a la izquierda"), run: () => insert("c", false) },
      { label: tt("Columna a la derecha"), run: () => insert("c", true) },
      { label: tt("Hoja nueva"), run: addSheet },
      "-",
      { label: noteAt(sel.anchor[0], sel.anchor[1]) ? tt("Editar nota…") : tt("Nota…"), sc: "Mayús+F2", run: () => setDlg("note") },
      { sub: tt("Gráfico"), items: [
        { label: tt("Columnas"), run: () => insertChart("column") },
        { label: tt("Barras"), run: () => insertChart("bar") },
        { label: tt("Líneas"), run: () => insertChart("line") },
        { label: tt("Área"), run: () => insertChart("area") },
        { label: tt("Circular"), run: () => insertChart("pie") },
      ] },
      { label: tt("Función…"), sc: "Mayús+F3", run: () => setDlg("functions") },
      { sub: tt("Funciones frecuentes"), items: [
        ["SUMA", tt("Suma")], ["PROMEDIO", tt("Promedio")], ["CONTAR", tt("Contar números")], ["MAX", tt("Máximo")], ["MIN", tt("Mínimo")],
      ].map(([f, l]) => ({ label: `${l} · ${f}`, run: () => autosum(f) })).concat([
        { label: `${tt("Condición")} · SI`, run: () => startEdit("=SI(", "edit") },
        { label: `${tt("Buscar")} · BUSCARV`, run: () => startEdit("=BUSCARV(", "edit") },
        { label: `${tt("Sumar si")} · SUMAR.SI`, run: () => startEdit("=SUMAR.SI(", "edit") },
        { label: `${tt("Fecha de hoy")} · HOY`, run: () => startEdit("=HOY()", "edit") },
      ]) },
    ] },
    { title: tt("Formato"), items: [
      { label: tt("Negrita"), sc: `${mod}B`, checked: !!cur.b, run: () => toggle("b") },
      { label: tt("Cursiva"), sc: `${mod}I`, checked: !!cur.i, run: () => toggle("i") },
      { label: tt("Subrayado"), sc: `${mod}U`, checked: !!cur.u, run: () => toggle("u") },
      { label: tt("Tachado"), checked: !!cur.s, run: () => toggle("s") },
      "-",
      { sub: tt("Número"), items: [...FORMATS.filter((f) => f.id !== "custom").map((f) => ({ label: f.label, checked: (cur.fmt ?? "general") === f.id, run: () => setFmt(f.id) })), "-" as const, { label: tt("Más formatos…"), sc: `${mod}1`, run: () => setDlg("format") }] },
      { label: tt("Formato de número…"), sc: `${mod}1`, run: () => setDlg("format") },
      { sub: tt("Alineación vertical"), items: [
        { label: tt("Arriba"), checked: cur.va === "top", run: () => setVAlign("top") },
        { label: tt("En medio"), checked: cur.va === "middle", run: () => setVAlign("middle") },
        { label: tt("Abajo"), checked: !cur.va || cur.va === "bottom", run: () => setVAlign("bottom") },
      ] },
      { label: tt("Ajustar texto"), checked: !!cur.wrap, run: () => toggle("wrap") },
      { sub: tt("Bordes"), items: [
        { label: tt("Todos los bordes"), run: () => borderSel("all", "thin") },
        { label: tt("Borde exterior"), run: () => borderSel("outer", "thin") },
        { label: tt("Borde exterior grueso"), run: () => borderSel("thickOuter", "thick") },
        { label: tt("Borde inferior"), run: () => borderSel("bottom", "thin") },
        { label: tt("Doble borde inferior"), run: () => borderSel("bottomDouble", "double") },
        { label: tt("Sin bordes"), run: () => borderSel("none", "thin") },
      ] },
      { label: painter ? tt("Dejar de copiar formato") : tt("Copiar formato"), run: () => startPainter(false) },
      "-",
      { sub: tt("Filas y columnas"), items: [
        { label: tt("Ocultar filas"), run: () => hideAxis("r") },
        { label: tt("Mostrar filas"), disabled: !hiddenInSel("r"), run: () => unhideAxis("r") },
        { label: tt("Ocultar columnas"), run: () => hideAxis("c") },
        { label: tt("Mostrar columnas"), disabled: !hiddenInSel("c"), run: () => unhideAxis("c") },
        "-",
        { label: tt("Mostrar todo"), disabled: !sheet?.hideR?.length && !sheet?.hideC?.length, run: () => { unhideAxis("r", true); unhideAxis("c", true); } },
      ] },
      "-",
      { sub: tt("Combinar celdas"), items: [
        { label: tt("Combinar y centrar"), run: () => mergeSel("center") },
        { label: tt("Combinar"), run: () => mergeSel("all") },
        { label: tt("Combinar en horizontal"), run: () => mergeSel("across") },
        { label: tt("Separar celdas"), disabled: !selHasMerge, run: unmergeSel },
      ] },
      { label: tt("Formato condicional…"), run: () => openPanel("cond") },
      "-",
      { label: tt("Borrar formato"), run: () => styleSel(() => ({})) },
    ] },
    { title: tt("Datos"), items: [
      { label: tt("Ordenar de A a Z"), run: () => sort(true) },
      { label: tt("Ordenar de Z a A"), run: () => sort(false) },
      { label: tt("Ordenar rango…"), run: () => setDlg("sort") },
      "-",
      { label: tt("Filtro"), checked: !!sheet?.filter, run: toggleFilter },
      { label: tt("Borrar todos los filtros"), disabled: !sheet?.filter || !Object.keys(sheet.filter.hide).length, run: clearFilters },
      "-",
      { label: tt("Validación de datos…"), run: () => openPanel("valid") },
      { label: tt("Quitar duplicados…"), run: () => setDlg("dedupe") },
      { label: tt("Dividir texto en columnas…"), run: () => setDlg("split") },
      { label: tt("Rangos con nombre…"), run: () => setDlg("names") },
      "-",
      { label: tt("Eliminar filas"), run: () => remove("r") },
      { label: tt("Eliminar columnas"), run: () => remove("c") },
    ] },
  ];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (view !== "editor") return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === "p") { e.preventDefault(); print(); }
      if (ctrl && e.key.toLowerCase() === "o") { e.preventDefault(); fileRef.current?.click(); }
      if (ctrl && !e.shiftKey && e.key.toLowerCase() === "f") { e.preventDefault(); setFind((f) => f ?? "find"); }
      if (ctrl && e.key.toLowerCase() === "h") { e.preventDefault(); setFind("replace"); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  /* ───────────── Barra de estado ───────────── */

  const stats = useMemo(() => {
    if (!sheet || !calc) return null;
    const q = rect;
    if (q.r0 === q.r1 && q.c0 === q.c1) return null;
    let sum = 0, n = 0, count = 0;
    const visit = (r: number, c: number) => { const v = calc.value(si, r, c); if (v === null || v === "") return; count++; if (typeof v === "number") { sum += v; n++; } };
    if ((q.r1 - q.r0 + 1) * (q.c1 - q.c0 + 1) > 50000) { for (const k of Object.keys(sheet.cells)) { const [r, c] = k.split(",").map(Number); if (r >= q.r0 && r <= q.r1 && c >= q.c0 && c <= q.c1) visit(r, c); } }
    else for (let r = q.r0; r <= q.r1; r++) for (let c = q.c0; c <= q.c1; c++) visit(r, c);
    return { sum, avg: n ? sum / n : null, count, n };
  }, [sheet, calc, si, rect]);

  /* ───────────── Barra de fórmulas ───────────── */

  const fxValue = edit ?? (sheet ? editText(rawAt(sel.anchor[0], sel.anchor[1]), styleAt(sel.anchor[0], sel.anchor[1])) : "");
  const suggest = useMemo(() => {
    if (!edit || !edit.startsWith("=")) return [];
    const m = /([A-Za-zÁÉÍÓÚÑáéíóúñ.]{2,})$/.exec(edit);
    if (!m) return [];
    const w = m[1].toUpperCase();
    return FUNCTION_NAMES.filter((f) => f.startsWith(w) && f !== w).slice(0, 6);
  }, [edit]);
  /** Función en la que está el cursor y argumento actual, para la ayuda bajo la barra de fórmulas. */
  const fnHint = useMemo(() => {
    if (!edit || !edit.startsWith("=")) return null;
    let depth = 0, arg = 0, inStr = false;
    for (let i = edit.length - 1; i >= 0; i--) {
      const ch = edit[i];
      if (ch === '"') inStr = !inStr;
      if (inStr) continue;
      if (ch === ")") depth++;
      else if (ch === "(") {
        if (depth === 0) {
          const m = /([A-Za-zÁÉÍÓÚÑáéíóúñ][A-Za-z0-9ÁÉÍÓÚÑáéíóúñ.]*)$/.exec(edit.slice(0, i));
          const info = m && fnInfo(m[1].toUpperCase());
          return info ? { info, arg } : null;
        }
        depth--;
      } else if ((ch === ";" || (ch === "," && !locale().startsWith("es"))) && depth === 0) arg++;
    }
    return null;
  }, [edit]);
  const applySuggest = (f: string) => {
    if (edit === null) return;
    setEdit(edit.replace(/([A-Za-zÁÉÍÓÚÑáéíóúñ.]{2,})$/, `${f}(`));
    requestAnimationFrame(() => { const t = document.querySelector<HTMLTextAreaElement>(".cj-editor, .cj-fx-input:focus"); t?.focus(); if (t) t.selectionStart = t.selectionEnd = t.value.length; });
  };

  const goTo = (text: string) => {
    setNameBox(null);
    const named = nameRange(text.trim());
    if (named) { const b = bookRef.current!; if (named.si !== b.active) { const nb = { ...b, active: named.si }; bookRef.current = nb; setBook(nb); } setSel({ anchor: [named.q.r0, named.q.c0], focus: [named.q.r1, named.q.c1] }); requestAnimationFrame(() => { gridRef.current?.scrollTo(named.q.r0, named.q.c0); gridRef.current?.focus(); }); return; }
    const [a, b] = text.trim().split(":");
    const A = parseAddr(a ?? ""), B = parseAddr(b ?? a ?? "");
    if (!A || !B) { toast.error(tt("Escribe una celda (B5), un rango (A1:C10) o un rango con nombre.")); return; }
    setSel({ anchor: A, focus: B });
    gridRef.current?.scrollTo(B[0], B[1]);
    gridRef.current?.focus();
  };

  const cellValue = calc && sheet ? calc.value(si, sel.anchor[0], sel.anchor[1]) : null;

  /* ───────────── Biblioteca ───────────── */

  if (view === "library" || !book || !sheet || !calc) {
    return (
      <AppFrame app="hojas" title={tt("Mis hojas")}>
        <Toaster position="bottom-center" richColors closeButton />
        <Library
          back={book ? { label: tt("Volver a la hoja"), onClick: () => setView("editor") } : undefined}
          app="hojas" heading={tt("Mis hojas")} newLabel={tt("Nuevo libro")}
          items={items.map((e) => ({ id: e.id, title: e.title, updatedAt: e.updatedAt, meta: e.meta, preview: e.preview, thumb: e.thumb }))}
          templates={TEMPLATES.map((t) => ({ id: t.id, name: t.name, description: t.description, tag: t.tag, kind: t.kind }))}
          accept={ACCEPT} onImport={(f) => void importFile(f)}
          onOpen={async (id) => { const d = await store.get(id); if (d) open(d); }}
          onCreate={(t) => void create(t)}
          onRename={async (id, title) => { const d = await store.get(id); if (!d) return; const n = { ...d, title, updatedAt: new Date().toISOString() }; await saveBook(n); if (book?.id === id) setBook(n); }}
          onDuplicate={async (id) => { const d = await store.get(id); if (!d) return; const n = newBook(tt("{0} (copia)", d.title), d.sheets); await saveBook(n); }}
          onDelete={async (id) => { await store.remove(id); if (book?.id === id) setBook(null); }}
        />
      </AppFrame>
    );
  }

  /* ───────────── Editor ───────────── */

  return (
    <AppFrame app="hojas" title={book.title}>
      <Toaster position="bottom-center" richColors closeButton />
      <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
      <AppHeader
        app="hojas"
        onAppClick={() => setView("library")}
        title={book.title}
        onTitle={(title) => commit({ ...book, title }, false)}
        titlePlaceholder={tt("Libro sin título")}
        save={save}
        menus={menus}
        actions={<>
          <CollabBadge session={openRoom} onClick={() => setCollabOpen(true)} />
          <ActionButton onClick={() => void exportAs("csv")} title={tt("Descargar esta hoja como CSV")}>CSV</ActionButton>
          <ActionButton primary onClick={() => void exportAs("xlsx")} title={tt("Descargar como Excel (.xlsx)")}><Download /> XLSX</ActionButton>
        </>}
      />
      <Toolbar>
        <ToolGroup>
          <ToolButton title={tt("Deshacer")} onClick={undo} disabled={!hist.current.past.length}><Undo2 /></ToolButton>
          <ToolButton title={tt("Rehacer")} onClick={redo} disabled={!hist.current.future.length}><Redo2 /></ToolButton>
        </ToolGroup>
        <ToolGroup>
          <select className="st-select cj-fmt" aria-label={tt("Formato de número")} value={cur.fmt ?? "general"} onChange={(e) => setFmt(e.target.value as NumFmt)}>
            {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
          <ToolButton title={tt("Moneda (€)")} active={cur.fmt === "currency"} onClick={() => setFmt(cur.fmt === "currency" ? "general" : "currency")}><Euro /></ToolButton>
          <ToolButton title={tt("Porcentaje")} active={cur.fmt === "percent"} onClick={() => setFmt(cur.fmt === "percent" ? "general" : "percent")}><Percent /></ToolButton>
          <ToolButton title={tt("Menos decimales")} onClick={() => decimals(-1)}><span className="cj-dec">,0<Minus size={10} /></span></ToolButton>
          <ToolButton title={tt("Más decimales")} onClick={() => decimals(1)}><span className="cj-dec">,00<Plus size={10} /></span></ToolButton>
        </ToolGroup>
        <ToolGroup>
          <select className="st-select cj-font" aria-label={tt("Tipo de letra")} value={cur.ff ?? "sans"} onChange={(e) => setFontFamily(e.target.value)}>
            <option value="sans">Inter</option><option value="serif">{tt("Serif")}</option><option value="mono">{tt("Monoespaciada")}</option>
          </select>
          <select className="st-select cj-size" aria-label={tt("Tamaño de letra")} value={cur.fs ?? 10} onChange={(e) => setFontSize(Number(e.target.value))}>
            {(SIZES.includes(cur.fs ?? 10) ? SIZES : [...SIZES, cur.fs!].sort((a, b) => a - b)).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          <ToolButton title={tt("Copiar formato (doble clic para varios rangos)")} active={!!painter} onClick={() => startPainter(false)} onDoubleClick={() => { setPainter(null); requestAnimationFrame(() => startPainter(true)); }}><Paintbrush /></ToolButton>
        </ToolGroup>
        <ToolGroup>
          <ToolButton title={tt("Negrita")} active={!!cur.b} onClick={() => toggle("b")}><Bold /></ToolButton>
          <ToolButton title={tt("Cursiva")} active={!!cur.i} onClick={() => toggle("i")}><Italic /></ToolButton>
          <ToolButton title={tt("Subrayado")} active={!!cur.u} onClick={() => toggle("u")}><Underline /></ToolButton>
          <ToolButton title={tt("Tachado")} active={!!cur.s} onClick={() => toggle("s")}><Strikethrough /></ToolButton>
          <ColorPick icon={<Type />} label={tt("Color del texto")} value={cur.color} onPick={(c) => styleSel((st) => ({ ...st, color: c }))} />
          <ColorPick icon={<PaintBucket />} label={tt("Color de relleno")} value={cur.bg} onPick={(c) => styleSel((st) => ({ ...st, bg: c }))} />
        </ToolGroup>
        <ToolGroup>
          <ToolButton title={tt("Alinear a la izquierda")} active={cur.align === "left"} onClick={() => styleSel((st) => ({ ...st, align: st.align === "left" ? undefined : "left" }))}><AlignLeft /></ToolButton>
          <ToolButton title={tt("Centrar")} active={cur.align === "center"} onClick={() => styleSel((st) => ({ ...st, align: st.align === "center" ? undefined : "center" }))}><AlignCenter /></ToolButton>
          <ToolButton title={tt("Alinear a la derecha")} active={cur.align === "right"} onClick={() => styleSel((st) => ({ ...st, align: st.align === "right" ? undefined : "right" }))}><AlignRight /></ToolButton>
          <ToolButton title={tt("Arriba")} active={cur.va === "top"} onClick={() => setVAlign("top")}><AlignVerticalJustifyStart /></ToolButton>
          <ToolButton title={tt("En medio")} active={cur.va === "middle"} onClick={() => setVAlign("middle")}><AlignVerticalJustifyCenter /></ToolButton>
          <ToolButton title={tt("Abajo")} active={!cur.va || cur.va === "bottom"} onClick={() => setVAlign("bottom")}><AlignVerticalJustifyEnd /></ToolButton>
          <ToolButton title={tt("Ajustar texto")} active={!!cur.wrap} onClick={() => toggle("wrap")}><WrapText /></ToolButton>
          <BorderMenu onApply={borderSel} />
          <ToolButton title={selHasMerge ? tt("Separar celdas") : tt("Combinar y centrar")} active={selHasMerge} onClick={() => (selHasMerge ? unmergeSel() : mergeSel("center"))}><TableCellsMerge /></ToolButton>
        </ToolGroup>
        <ToolGroup>
          <ToolButton title={tt("Autosuma ({0})", "Alt+=")} onClick={() => autosum()}><Sigma /></ToolButton>
          <ToolButton title={tt("Insertar función ({0})", "Mayús+F3")} onClick={() => setDlg("functions")}><SquareFunction /></ToolButton>
          <ToolButton title={tt("Ordenar de A a Z")} onClick={() => sort(true)}><ArrowDownAZ /></ToolButton>
          <ToolButton title={tt("Ordenar de Z a A")} onClick={() => sort(false)}><ArrowUpAZ /></ToolButton>
          <ToolButton title={sheet.freezeR ? tt("Movilizar paneles") : tt("Inmovilizar la primera fila")} active={!!sheet.freezeR || !!sheet.freezeC} onClick={() => setFreeze(sheet.freezeR || sheet.freezeC ? 0 : 1, 0)}><Snowflake /></ToolButton>
          <ToolButton title={tt("Filtro")} active={!!sheet.filter} onClick={toggleFilter}><Filter /></ToolButton>
          <ToolButton title={tt("Formato condicional")} active={panel === "cond"} onClick={() => (panel === "cond" ? setPanel(null) : openPanel("cond"))}><span className="cj-cf-ic" aria-hidden /></ToolButton>
          <ToolButton title={tt("Insertar gráfico")} onClick={() => insertChart()}><BarChart3 /></ToolButton>
        </ToolGroup>
      </Toolbar>

      <div className="cj-fx no-print">
        {nameBox !== null
          ? <input className="cj-name" autoFocus value={nameBox} aria-label={tt("Ir a la celda")} onChange={(e) => setNameBox(e.target.value)} onBlur={() => setNameBox(null)} onKeyDown={(e) => { if (e.key === "Enter") goTo(nameBox); if (e.key === "Escape") { setNameBox(null); gridRef.current?.focus(); } }} />
          : <button type="button" className="cj-name" title={tt("Ir a una celda o rango")} onClick={() => setNameBox(rectAddr(rect))}>{rectAddr(rect)}</button>}
        <button type="button" className="cj-fx-label" title={tt("Insertar función")} aria-label={tt("Insertar función")} onClick={() => setDlg("functions")}>fx</button>
        <div className="cj-fx-field">
          <textarea
            ref={fxRef}
            className="cj-fx-input"
            rows={1}
            value={fxValue}
            spellCheck={false}
            aria-label={tt("Contenido de la celda")}
            onFocus={() => { if (edit === null) startEdit(null, "edit"); }}
            onChange={(e) => { setEdit(e.target.value); setEditMode("edit"); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.altKey) { e.preventDefault(); endEdit(true, [1, 0]); }
              else if (e.key === "Escape") { e.preventDefault(); endEdit(false); }
              else if (e.key === "Tab") { e.preventDefault(); endEdit(true, [0, 1]); }
            }}
          />
          {suggest.length > 0 && (
            <div className="cj-suggest" role="listbox" aria-label={tt("Funciones")}>
              {suggest.map((f) => <button key={f} type="button" role="option" aria-selected={false} onPointerDown={(e) => { e.preventDefault(); applySuggest(f); }}>{f}</button>)}
            </div>
          )}
        </div>
        {fnHint && suggest.length === 0 && (
          <div className="cj-fn-hint" role="status">
            <strong>{fnName(fnHint.info)}</strong>(<span>{fnArgs(fnHint.info).split(locale().startsWith("es") ? ";" : ",").map((a, i, all) => <span key={i} className={i === Math.min(fnHint.arg, all.length - 1) ? "is-on" : undefined}>{a.trim()}{i < all.length - 1 ? (locale().startsWith("es") ? "; " : ", ") : ""}</span>)}</span>)
            <em>{fnDesc(fnHint.info)}</em>
          </div>
        )}
        {cellValue instanceof FErr && edit === null && <span className="cj-fx-err" title={errorHelp(cellValue.code)}>{errorHelp(cellValue.code)}</span>}
      </div>

      <div className="st-body cj-body">
      <Grid
        ref={gridRef}
        sheet={sheet}
        si={si}
        calc={calc}
        sel={sel}
        onSel={(s) => { const cv = merges.covered.get(key(s.anchor[0], s.anchor[1])); setSel(cv && s.anchor[0] === s.focus[0] && s.anchor[1] === s.focus[1] ? { anchor: [cv.r0, cv.c0], focus: [cv.r0, cv.c0] } : cv ? { ...s, anchor: [cv.r0, cv.c0] } : s); if (chartSel) setChartSel(null); setMenu(null); }}
        merges={merges}
        cond={cond}
        hidden={hidden}
        hiddenC={hiddenC}
        others={others}
        invalid={invalid}
        filterHead={filterHead}
        listAt={anchorValid?.type === "list"}
        onFilterClick={(c, x, y) => setMenu({ kind: "filter", c, x, y })}
        onListClick={(x, y) => setMenu({ kind: "list", x, y })}
        edit={edit}
        editMode={editMode}
        onEditStart={startEdit}
        onEditChange={(t) => setEdit(t)}
        onEditEnd={endEdit}
        onKey={onKey}
        onColWidth={(c, w) => change((s) => { if (w === null) delete s.colW[c]; else s.colW[c] = w; return s; })}
        onRowHeight={(r, h) => change((s) => { if (h === null) delete s.rowH[r]; else s.rowH[r] = h; return s; })}
        onFill={(src, dst) => { change((s) => fill(s, src, dst)); setSel({ anchor: [dst.r0, dst.c0], focus: [dst.r1, dst.c1] }); }}
        onContext={(x, y) => setCtx({ x, y })}
        marquee={clip && clip.sheet === si ? { r0: clip.origin[0], c0: clip.origin[1], r1: clip.origin[0] + clip.rows - 1, c1: clip.origin[1] + clip.cols - 1 } : null}
        zoom={zoom / 100}
        grid={grid}
        dark={dark}
        onRefPick={refPick}
        onCopy={onCopy}
        onPaste={onPaste}
        overlay={(scroll, z) => (
          <ChartLayer sheet={sheet} si={si} calc={calc} scroll={scroll} z={z} dark={dark} selected={chartSel} fmt={chartFmt}
            onSelect={(id) => { setChartSel(id); requestAnimationFrame(() => gridRef.current?.focus()); }}
            onChange={updateChart}
            onEdit={(id) => { setChartSel(id); setChartPanel(true); }} />
        )}
      />
      {find && calc && <FindPanel book={book} si={si} calc={calc} replace={find === "replace"} onGo={findGo} onReplace={findReplace} onClose={() => { setFind(null); requestAnimationFrame(() => gridRef.current?.focus()); }} />}
      {panel === "cond" && !chartPanel && <CondPanel rules={sheet.cond ?? []} selection={rectAddr(rect)} onChange={setRules} onClose={() => setPanel(null)} />}
      {panel === "valid" && !chartPanel && <ValidPanel current={selValidation} selection={rectAddr(rect)} onSave={(v) => { saveValidation(v); toast.success(tt("Validación guardada.")); }} onRemove={removeValidation} onClose={() => setPanel(null)} />}
      {chartPanel && activeChart && <ChartPanel chart={activeChart} selection={rectAddr(rect)} onChange={updateChart} onDelete={() => deleteChart(activeChart.id)} onClose={() => setChartPanel(false)} />}
      </div>
      {edit !== null && suggest.length > 0 && document.activeElement?.classList.contains("cj-editor") && (
        <div className="cj-suggest is-floating" role="listbox" aria-label={tt("Funciones")}>
          {suggest.map((f) => <button key={f} type="button" role="option" aria-selected={false} onPointerDown={(e) => { e.preventDefault(); applySuggest(f); }}>{f}</button>)}
        </div>
      )}

      <div className="cj-tabs no-print" role="tablist" aria-label={tt("Hojas")}>
        <button type="button" className="cj-tab-add" title={tt("Hoja nueva")} aria-label={tt("Hoja nueva")} onClick={addSheet}><Plus size={14} /></button>
        {book.sheets.map((s, i) => renaming === i
          ? <input key={s.id} className="cj-tab is-on cj-tab-input" autoFocus defaultValue={s.name} aria-label={tt("Nombre de la hoja")} onBlur={(e) => renameSheet(i, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") renameSheet(i, e.currentTarget.value); if (e.key === "Escape") setRenaming(null); }} />
          : <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={i === si}
              className={`cj-tab${i === si ? " is-on" : ""}`}
              style={s.tab ? ({ "--tab": s.tab } as React.CSSProperties) : undefined}
              onClick={() => selectSheet(i)}
              onDoubleClick={() => setRenaming(i)}
              onContextMenu={(e) => { e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY, items: [
                { label: tt("Cambiar nombre"), run: () => setRenaming(i) },
                { label: tt("Duplicar"), run: () => duplicateSheet(i) },
                { label: tt("Mover a la izquierda"), run: () => moveSheet(i, -1) },
                { label: tt("Mover a la derecha"), run: () => moveSheet(i, 1) },
                "-",
                { swatches: TAB_COLORS, current: s.tab, pick: (c?: string) => setTabColor(i, c) },
                "-",
                ...(book.sheets.length > 1 ? [{ label: tt("Eliminar hoja"), run: () => deleteSheet(i), danger: true }] : []),
              ] }); }}
            >{s.name}</button>)}
      </div>

      <StatusBar right={<ZoomControl value={zoom} onChange={setZoom} />}>
        {stats
          ? <span className="cj-stats">
              {stats.n > 0 && <span>{tt("Suma")}: <strong>{display(stats.sum, cur.fmt === "currency" || cur.fmt === "percent" ? cur : { dec: Number.isInteger(stats.sum) ? 0 : 2 })}</strong></span>}
              {stats.avg !== null && <span>{tt("Promedio")}: <strong>{display(stats.avg, cur.fmt === "currency" || cur.fmt === "percent" ? cur : { dec: Number.isInteger(stats.avg) ? 0 : 2 })}</strong></span>}
              <span>{tt("Recuento")}: <strong>{stats.count}</strong></span>
            </span>
          : <span>{sheet.name} · {addr(sel.anchor[0], sel.anchor[1])}</span>}
      </StatusBar>

      {ctx && (() => { const list = ctx.items ?? contextItems(); return (
        <div className="cj-ctx" role="menu" style={{ left: Math.min(ctx.x, window.innerWidth - 250), top: Math.max(8, Math.min(ctx.y, window.innerHeight - 28 * list.length - 20)) }}>
          {list.map((it, i) => it === "-"
            ? <div key={i} className="cj-ctx-sep" />
            : "swatches" in it
            ? <div key={i} className="cj-ctx-swatches" role="group" aria-label={tt("Color de la pestaña")}>
                <span>{tt("Color de la pestaña")}</span>
                <div>{it.swatches.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={it.current === c} style={{ background: c }} onClick={() => { setCtx(null); it.pick(c); }} />)}
                  <button type="button" className="is-none" aria-label={tt("Sin color")} title={tt("Sin color")} onClick={() => { setCtx(null); it.pick(undefined); }}><X size={11} /></button></div>
              </div>
            : <button key={i} type="button" role="menuitem" className={it.danger ? "is-danger" : undefined} onClick={() => { setCtx(null); it.run(); requestAnimationFrame(() => gridRef.current?.focus()); }}><span>{it.label}</span>{it.sc && <kbd>{it.sc}</kbd>}</button>)}
        </div>
      ); })()}
      {collabOpen && <CollabDialog kind="hojas" shared={book.collab} session={openRoom} onShare={shareBook} onStop={stopSharing} onClose={() => setCollabOpen(false)} />}
      {dlg && (() => {
        const done = () => { setDlg(null); requestAnimationFrame(() => gridRef.current?.focus()); };
        const [r, c] = sel.anchor;
        const dq = dataRange();
        switch (dlg) {
          case "format": return <FormatDialog style={cur} value={calc.value(si, r, c)} onApply={(patch) => styleSel((st) => ({ ...st, fmt: patch.fmt === "general" ? undefined : patch.fmt, dec: patch.dec, code: patch.fmt === "custom" ? patch.code : undefined }))} onClose={done} />;
          case "note": return <NoteDialog cell={addr(r, c)} value={noteAt(r, c)} onSave={saveNote} onClose={done} />;
          case "functions": return <FunctionsDialog onInsert={(f) => { if (edit !== null && edit.startsWith("=")) setEdit(edit + `${f}(`); else startEdit(`=${f}(`, "edit"); setEditMode("edit"); }} onClose={() => setDlg(null)} />;
          case "names": return <NamesDialog names={book.names ?? {}} selection={`${/[^A-Za-z0-9_]/.test(sheet.name) ? `'${sheet.name}'` : sheet.name}!${rectAddr(rect).split(":").map((x) => x.replace(/([A-Z]+)(\d+)/, "$$$1$$$2")).join(":")}`} onChange={setNames} onGo={goTo} onClose={done} />;
          case "setup": return <PageSetupDialog value={sheet.print ?? {}} selection={rectAddr(rect)} onSave={savePrint} onPrint={(v) => print(si, v)} onClose={done} />;
          case "sort": return <SortDialog cols={[dq.c0, dq.c1]} headers={headerTexts(dq)} header={looksHeader(dq)} onSort={multiSort} onClose={done} />;
          case "dedupe": return <DedupeDialog cols={[dq.c0, dq.c1]} headers={headerTexts(dq)} header={looksHeader(dq)} onApply={dedupe} onClose={done} />;
          case "split": return <SplitDialog sample={Array.from({ length: Math.min(5, rect.r1 - rect.r0 + 1) }, (_, i) => rawAt(rect.r0 + i, rect.c0)).filter(Boolean)} onApply={splitText} onClose={done} />;
          case "keys": return <ShortcutsDialog onClose={done} />;
        }
      })()}
      {menu?.kind === "filter" && calc && filterHead && (
        <FilterMenu key={menu.c} x={menu.x} y={menu.y} values={columnValues(sheet, si, calc, menu.c, true)} hidden={sheet.filter?.hide[menu.c - filterHead.c0] ?? []}
          onApply={(h) => { setColumnFilter(menu.c, h); setMenu(null); requestAnimationFrame(() => gridRef.current?.focus()); }}
          onSort={(asc) => { sortFilterColumn(menu.c, asc); setMenu(null); requestAnimationFrame(() => gridRef.current?.focus()); }}
          onClose={() => { setMenu(null); requestAnimationFrame(() => gridRef.current?.focus()); }} />
      )}
      {menu?.kind === "list" && calc && anchorValid && (
        <ListMenu x={menu.x} y={menu.y} options={listOptions(anchorValid, sheet, si, calc)} current={display(calc.value(si, sel.anchor[0], sel.anchor[1]), styleAt(sel.anchor[0], sel.anchor[1]))}
          onPick={(v) => { const [r, c] = sel.anchor; change((s) => { writeCell(s, r, c, v); return s; }); setMenu(null); requestAnimationFrame(() => gridRef.current?.focus()); }}
          onClose={() => { setMenu(null); requestAnimationFrame(() => gridRef.current?.focus()); }} />
      )}
    </AppFrame>
  );
}

function errorHelp(code: string) {
  switch (code) {
    case "#DIV/0!": return tt("División entre cero");
    case "#REF!": return tt("Referencia que ya no existe");
    case "#NAME?": return tt("Función o nombre desconocido");
    case "#VALUE!": return tt("Tipo de valor incorrecto");
    case "#N/A": return tt("No se encontró el valor");
    case "#NUM!": return tt("Número no válido");
    case "#CIRC!": return tt("Referencia circular");
    default: return code;
  }
}
