import { syncSymbols } from "./symbols";
import { syncFonts } from "./fonts";
import { produce, type Draft } from "immer";
import { create } from "zustand";
import { find, uid } from "./ops";
import { blankDoc } from "./sample";
import type { Doc, Node, Paint, Style, Tool } from "./types";

/** Estado del documento y selección en un punto del historial. */
export type HistEntry = { doc: Doc; label: string; sel: string[] };
export type AnchorRef = { sub: number; idx: number };

export type BrushTexture = "none" | "pencil" | "chalk" | "charcoal" | "dry";

export type UIState = {
  rulers: boolean;
  grid: boolean;
  guides: boolean;
  snapGrid: boolean;
  snapObjects: boolean;
  outline: boolean;
  /** Prueba de impresión: el lienzo simula los colores en CMYK. */
  proof: boolean;
  checker: boolean;
  gridSize: number;
  rightPanel: boolean;
  leftPanel: boolean;
  dialog: null | "new" | "export" | "shortcuts" | "about" | "recent" | "repeat" | "blend" | "recolor" | "trace" | "guide";
  /** Guías bloqueadas: no se mueven ni se borran al arrastrarlas. */
  guidesLocked?: boolean;
  /** Guía que edita el cuadro «Guía» (si no hay, crea una nueva). */
  guideEdit?: string | null;
  /** Desplazamiento de las reglas cuando una barra flotante tapa el borde (tableta). */
  rulerT?: number;
  rulerL?: number;
  closedSections: Record<string, boolean>;
};

type State = {
  doc: Doc;
  past: HistEntry[];
  future: HistEntry[];
  lastLabel: string;
  gestureStart: Doc | null;
  selection: string[];
  anchorSel: AnchorRef[];
  tool: Tool;
  fillFocus: "fill" | "stroke";
  defaultStyle: Style;
  toolParams: { sides: number; points: number; inner: number; radius: number; brushSize: number; smooth: number; eraserSize: number; brushMode: "variable" | "uniform"; brushTaper: number; stabilizer: number; brushTexture: BrushTexture };
  view: { zoom: number; panX: number; panY: number };
  ui: UIState;
  saveState: "saved" | "saving" | "unsaved" | "error";
  /** Nombre del archivo enlazado (Guardar escribe sobre él), si lo hay. */
  fileName: string | null;
  clipboard: Node[];
  editingText: string | null;
  /** Modo aislamiento: id del grupo que se edita a solas (el resto se atenúa y no se puede tocar). */
  isolate: string | null;
  /** Aumenta cuando termina de cargar una fuente propia (para recomponer el texto). */
  fontTick: number;
  toast: { msg: string; kind: "info" | "error"; t: number } | null;
  cursor: { x: number; y: number };
};

type Actions = {
  commit: (label: string, fn: (d: Draft<Doc>) => void) => void;
  beginGesture: () => void;
  updateGesture: (fn: (d: Draft<Doc>) => void) => void;
  endGesture: (label: string) => void;
  cancelGesture: () => void;
  undo: () => void;
  redo: () => void;
  jumpTo: (pastIndex: number) => void;
  loadDoc: (doc: Doc, resetHistory?: boolean) => void;
  select: (ids: string[]) => void;
  setTool: (t: Tool) => void;
  set: (p: Partial<State>) => void;
  setUI: (p: Partial<UIState>) => void;
  setView: (p: Partial<State["view"]>) => void;
  notify: (msg: string, kind?: "info" | "error") => void;
};

const solid = (c: string): Paint => ({ type: "solid", color: c });

export const useEd = create<State & Actions>((set, get) => ({
  doc: blankDoc(),
  past: [],
  future: [],
  lastLabel: "Documento abierto",
  gestureStart: null,
  selection: [],
  anchorSel: [],
  tool: "select",
  fillFocus: "fill",
  defaultStyle: { fill: solid("#f4b63f"), stroke: solid("#1b1b1b"), strokeWidth: 1, cap: "butt", join: "miter", dash: [] },
  toolParams: { sides: 6, points: 5, inner: 0.5, radius: 16, brushSize: 6, smooth: 2.5, eraserSize: 24, brushMode: "variable", brushTaper: 0.5, stabilizer: 0, brushTexture: "none" },
  view: { zoom: 1, panX: 0, panY: 0 },
  ui: {
    rulers: true,
    grid: false,
    guides: true,
    snapGrid: false,
    snapObjects: true,
    outline: false,
    proof: false,
    checker: false,
    gridSize: 20,
    rightPanel: true,
    leftPanel: true,
    dialog: null,
    closedSections: { history: true, artboards: true, pathfinder: false },
  },
  saveState: "saved",
  fileName: null,
  clipboard: [],
  editingText: null,
  isolate: null,
  fontTick: 0,
  toast: null,
  cursor: { x: 0, y: 0 },

  commit: (label, fn) => {
    const { doc, past } = get();
    const next = produce(doc, fn);
    if (next === doc) return;
    set({
      doc: next,
      past: [...past.slice(-199), { doc, label: get().lastLabel, sel: get().selection }],
      lastLabel: label,
      future: [],
      saveState: "unsaved",
    });
    pruneSelection();
  },
  beginGesture: () => set({ gestureStart: get().doc }),
  updateGesture: (fn) => {
    const start = get().gestureStart;
    if (!start) return;
    set({ doc: produce(start, fn) });
  },
  endGesture: (label) => {
    const { gestureStart, doc, past } = get();
    if (!gestureStart) return;
    if (gestureStart !== doc) {
      set({
        past: [...past.slice(-199), { doc: gestureStart, label: get().lastLabel, sel: get().selection }],
        lastLabel: label,
        future: [],
        saveState: "unsaved",
      });
    }
    set({ gestureStart: null });
  },
  cancelGesture: () => {
    const g = get().gestureStart;
    if (g) set({ doc: g, gestureStart: null });
  },
  undo: () => {
    const { past, future, doc, lastLabel, selection } = get();
    if (!past.length) return;
    const prev = past[past.length - 1];
    set({
      doc: prev.doc,
      lastLabel: prev.label,
      selection: prev.sel,
      past: past.slice(0, -1),
      future: [{ doc, label: lastLabel, sel: selection }, ...future],
      saveState: "unsaved",
      anchorSel: [],
    });
    pruneSelection();
  },
  redo: () => {
    const { past, future, doc, lastLabel, selection } = get();
    if (!future.length) return;
    const next = future[0];
    set({
      doc: next.doc,
      lastLabel: next.label,
      selection: next.sel,
      past: [...past, { doc, label: lastLabel, sel: selection }],
      future: future.slice(1),
      saveState: "unsaved",
      anchorSel: [],
    });
    pruneSelection();
  },
  jumpTo: (i) => {
    const { past } = get();
    const steps = past.length - i;
    for (let k = 0; k < steps; k++) get().undo();
  },
  loadDoc: (doc, reset = true) => {
    if (!doc.id) doc = { ...doc, id: uid("doc") };
    set({
      doc,
      selection: [],
      anchorSel: [],
      editingText: null,
      isolate: null,
      ...(reset ? { past: [], future: [], lastLabel: "Documento abierto" } : {}),
    });
  },
  select: (ids) => set({ selection: ids, anchorSel: [] }),
  setTool: (t) => set({ tool: t, anchorSel: [], editingText: null }),
  set: (p) => set(p as State),
  setUI: (p) => set({ ui: { ...get().ui, ...p } }),
  setView: (p) => set({ view: { ...get().view, ...p } }),
  notify: (msg, kind = "info") => set({ toast: { msg, kind, t: Date.now() } }),
}));

function pruneSelection() {
  const { doc, selection } = useEd.getState();
  const kept = selection.filter((id) => find(doc, id));
  if (kept.length !== selection.length) useEd.setState({ selection: kept });
}

export const ed = () => useEd.getState();

// Las instancias de símbolos se resuelven con el registro: se actualiza en cada cambio de documento.
syncSymbols(useEd.getState().doc.symbols);
useEd.subscribe((s) => syncSymbols(s.doc.symbols));
// Fuentes propias del documento: se registran en el navegador.
useEd.subscribe((s, p) => { if (s.doc.fonts !== p.doc.fonts) syncFonts(s.doc.fonts); });
queueMicrotask(() => syncFonts(useEd.getState().doc.fonts));
