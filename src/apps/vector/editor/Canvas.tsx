import { proofDoc } from "./cmyk";
import { deepClone } from "./geom";
import { AL, SH } from "./touch";
import { produce } from "immer";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { SYMBOL_MIME } from "./SymbolsPanel";
import { applyShapeBuild, enterIsolation, eraseAlong, exitIsolation, isoGroup, insertNode, knifeAlong, placeSymbol, scissorsClick, setViewportEl, styledSelection, zoomTo } from "./actions";
import { buildRegions, regionAt, shapeBuildResult, type Region } from "./shapeBuilder";
import { ap, apv, inv, layoutCells, localBounds, matStr, mul, nearestOnSubs, P, rot, sc, splitSegment, subsToD, tr } from "./geom";
import { applyWorld, duplicate, find, isEffectivelyLocked, selectionBounds, topLevelOf, uid, walk, worldBounds, worldM, zSort } from "./ops";
import { simplifyPoints } from "./paperOps";
import { ArtNode, DocArt } from "./render";
import { sampleSubs, widthAt, type Sample, type WidthPt } from "./widthProfile";
import { ed, useEd } from "./store";
import type { Artboard, Doc, Node, PathNode, Pt, Rect, Style } from "./types";
import { isStyled } from "./types";

import { tt } from "@/suite/i18n";
type XY = { x: number; y: number };
type Gesture =
  | { k: "pan"; sx: number; sy: number; px: number; py: number }
  | { k: "move"; start: XY; ids: string[]; b: Rect; cands: Cands; moved: boolean }
  | { k: "scale"; h: string; b: Rect; ids: string[] }
  | { k: "rotate"; c: XY; a0: number; ids: string[] }
  | { k: "marquee"; start: XY; add: boolean }
  | { k: "shape"; start: XY }
  | { k: "pen"; start: XY }
  | { k: "pencil"; pts: XY[]; pr: number[] }
  | { k: "anchor"; start: XY; id: string }
  | { k: "handle"; id: string; sub: number; idx: number; which: "in" | "out" }
  | { k: "grad"; id: string; which: string }
  | { k: "guide-new"; axis: "x" | "y" }
  | { k: "guide-move"; id: string }
  | { k: "ab-new"; start: XY }
  | { k: "ab-move"; id: string; start: XY; ab: Artboard }
  | { k: "zoom-drag"; start: XY }
  | { k: "sb"; picked: number[]; remove: boolean }
  | { k: "textbox"; start: XY }
  | { k: "width"; id: string; idx: number; ws: WidthPt[]; c: Sample; sw: number };

type Cands = { xs: number[]; ys: number[] };

/** Presión del lápiz (0–1). El ratón y el dedo no la tienen: cuentan como presión completa. */
const pressureOf = (e: PointerEvent) => (e.pointerType === "pen" ? (e.pressure > 0 ? e.pressure : 0.5) : 1);

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const TOOL_CURSOR: Record<string, string> = {
  hand: "grab", zoom: "zoom-in", width: "crosshair", pen: "crosshair", pencil: "crosshair", brush: "crosshair", text: "text",
  rect: "crosshair", rrect: "crosshair", ellipse: "crosshair", line: "crosshair", polygon: "crosshair", star: "crosshair",
  eyedropper: "copy", artboard: "crosshair", gradient: "crosshair", eraser: "cell", scissors: "crosshair", knife: "crosshair", shapebuilder: "crosshair",
};

function collectCands(doc: Doc, exclude: Set<string>): Cands {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const l of doc.layers) {
    if (!l.visible) continue;
    for (const n of l.children) {
      if (exclude.has(n.id) || !n.visible) continue;
      const b = worldBounds(doc, n.id);
      if (!b) continue;
      xs.push(b.x, b.x + b.w / 2, b.x + b.w);
      ys.push(b.y, b.y + b.h / 2, b.y + b.h);
    }
  }
  for (const a of doc.artboards) {
    xs.push(a.x, a.x + a.w / 2, a.x + a.w);
    ys.push(a.y, a.y + a.h / 2, a.y + a.h);
    // Bordes de las columnas y filas de la rejilla de maquetación.
    const { cols, rows } = layoutCells(a);
    for (const c of cols) xs.push(c.x, c.x + c.w);
    for (const r of rows) ys.push(r.y, r.y + r.h);
  }
  return { xs, ys };
}

export function Canvas() {
  const doc = useEd((s) => s.doc);
  const isolateId = useEd((s) => s.isolate);
  useEd((s) => s.fontTick); // recompone el texto al cargar una fuente propia
  const iso = isolateId ? isoGroup(doc) : null;
  const selection = useEd((s) => s.selection);
  const anchorSel = useEd((s) => s.anchorSel);
  const tool = useEd((s) => s.tool);
  const view = useEd((s) => s.view);
  const ui = useEd((s) => s.ui);
  const editingText = useEd((s) => s.editingText);
  const toolParams = useEd((s) => s.toolParams);

  const vpRef = useRef<HTMLDivElement>(null);
  const g = useRef<Gesture | null>(null);
  const [space, setSpace] = useState(false);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [draft, setDraft] = useState<Rect | null>(null);
  const [lineDraft, setLineDraft] = useState<[XY, XY] | null>(null);
  const [pen, setPen] = useState<Pt[]>([]);
  const [hover, setHover] = useState<XY | null>(null);
  const [pencil, setPencil] = useState<XY[]>([]);
  const [smart, setSmart] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] });
  /** Medidas con Alt: distancia de la selección a lo que hay bajo el puntero (o a su mesa). */
  const [measure, setMeasure] = useState<string | null>(null);
  const [guideDraft, setGuideDraft] = useState<{ axis: "x" | "y"; pos: number } | null>(null);
  /** Etiqueta con la posición de la guía que se arrastra (relativa a la mesa activa). */
  const [guideTip, setGuideTip] = useState<{ axis: "x" | "y"; pos: number; cx: number; cy: number } | null>(null);
  const lastGuideTap = useRef<{ id: string; t: number } | null>(null);
  const coarse = useMemo(() => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches, []);
  const [sb, setSb] = useState<{ regions: Region[]; ids: string[] } | null>(null);
  const [sbHover, setSbHover] = useState(-1);
  const [sbPick, setSbPick] = useState<{ picked: number[]; remove: boolean } | null>(null);
  const pointers = useRef(new Map<number, XY>());
  const tap = useRef<{ t: number; max: number; moved: boolean; start: Map<number, XY> } | null>(null);
  const pinch = useRef<{ d: number; z: number; cx: number; cy: number; px: number; py: number } | null>(null);

  useLayoutEffect(() => {
    setViewportEl(vpRef.current);
    return () => { setViewportEl(null); };
  }, []);

  // keys: space for hand, Enter/Escape for pen
  useEffect(() => {
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      return t.closest("input,textarea,select,[contenteditable=true]");
    };
    const down = (e: KeyboardEvent) => {
      if (typing(e)) return;
      if (e.code === "Space" && !e.repeat) {
        setSpace(true);
        e.preventDefault();
      }
      if ((e.key === "Enter" || e.key === "Escape") && penRef.current.length) {
        finishPen(false);
        e.stopImmediatePropagation();
        e.preventDefault();
      } else if (e.key === "Escape" && ed().isolate && !ed().editingText) {
        exitIsolation();
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") setSpace(false); if (e.key === "Alt") setMeasure(null); };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // Constructor de formas: zonas de la selección actual.
  useEffect(() => {
    if (tool !== "shapebuilder") { setSb(null); return; }
    const ids = zSort(doc, styledSelection().filter((id) => !isEffectivelyLocked(doc, id)));
    if (ids.length < 2) { setSb(null); return; }
    let alive = true;
    void buildRegions(doc, ids).then((regions) => { if (alive) setSb(regions.length ? { regions, ids } : null); });
    return () => { alive = false; };
  }, [tool, doc, selection]);

  const penRef = useRef<Pt[]>([]);
  const moveBase = useRef<Doc | null>(null);
  penRef.current = pen;
  useEffect(() => {
    if (tool !== "pen" && penRef.current.length) finishPen(false);
  }, [tool]);

  // wheel zoom/pan (non-passive)
  useEffect(() => {
    const el = vpRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { view } = ed();
      const r = el.getBoundingClientRect();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      if (e.ctrlKey || e.metaKey || e.altKey) zoomTo(view.zoom * Math.exp(-dy * 0.0025), e.clientX - r.left, e.clientY - r.top);
      else {
        const dx = e.deltaX * (e.deltaMode === 1 ? 16 : 1);
        ed().setView(e.shiftKey ? { panX: view.panX - dy } : { panX: view.panX - dx, panY: view.panY - dy });
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const toWorld = (cx: number, cy: number): XY => {
    const r = vpRef.current!.getBoundingClientRect();
    const v = ed().view;
    return { x: (cx - r.left - v.panX) / v.zoom, y: (cy - r.top - v.panY) / v.zoom };
  };
  const toScreen = (p: XY) => ({ x: p.x * view.zoom + view.panX, y: p.y * view.zoom + view.panY });

  const snapPt = (p: XY, exclude?: Set<string>): XY => {
    const { ui, doc, view } = ed();
    let { x, y } = p;
    const th = 6 / view.zoom;
    if (ui.snapGrid) {
      x = Math.round(x / ui.gridSize) * ui.gridSize;
      y = Math.round(y / ui.gridSize) * ui.gridSize;
    }
    const gx = ui.guides ? doc.guides.filter((q) => q.axis === "x").map((q) => q.pos) : [];
    const gy = ui.guides ? doc.guides.filter((q) => q.axis === "y").map((q) => q.pos) : [];
    const c = ui.snapObjects ? collectCands(doc, exclude ?? new Set()) : { xs: [], ys: [] };
    const near = (v: number, arr: number[]) => {
      let best = v, d = th;
      for (const a of arr) if (Math.abs(a - v) < d) { d = Math.abs(a - v); best = a; }
      return best;
    };
    return { x: near(x, [...gx, ...c.xs]), y: near(y, [...gy, ...c.ys]) };
  };

  const finishPen = (closed: boolean) => {
    const pts = penRef.current;
    setPen([]);
    setHover(null);
    if (pts.length < 2) return;
    const st = deepClone(ed().defaultStyle);
    if (!closed) st.fill = { type: "none" };
    if (st.stroke.type === "none" && st.fill.type === "none") st.stroke = { type: "solid", color: "#1b1b1b" };
    insertNode(
      { id: uid("p"), type: "path", name: "Trazado", visible: true, locked: false, opacity: 1, m: [1, 0, 0, 1, 0, 0], fillRule: "nonzero", subs: [{ closed, pts }], style: st },
      "Pluma",
    );
  };

  const hitNode = (target: EventTarget | null): string | null => {
    const el = (target as Element | null)?.closest?.("[data-art] [data-node-id]");
    return el ? el.getAttribute("data-node-id") : null;
  };

  const resolveSelectable = (leaf: string, direct: boolean): string | null => {
    const { doc, selection } = ed();
    if (isEffectivelyLocked(doc, leaf)) return null;
    const f = find(doc, leaf);
    if (!f) return null;
    const iso = isoGroup(doc);
    if (iso) {
      // Aislado: solo cuenta lo que hay dentro del grupo, y se elige su hijo directo.
      const chain = [...f.ancestors.map((a) => a.id), leaf];
      const k = chain.indexOf(iso.id);
      if (k < 0 || leaf === iso.id) return null;
      if (direct) return leaf;
      const inner = chain.slice(k + 1);
      return inner.find((id) => selection.includes(id)) ?? inner[0];
    }
    if (direct) return leaf;
    const chain = [...f.ancestors.map((a) => a.id), leaf];
    const already = chain.find((id) => selection.includes(id));
    return already ?? topLevelOf(doc, leaf);
  };

  const onDown = (e: RPE<HTMLDivElement>) => {
    if (e.button === 2) return;
    const el = vpRef.current!;
    el.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerType === "touch") {
      // Toque con dos dedos = deshacer, con tres = rehacer (como en Linearity Curve y Procreate).
      const n = pointers.current.size;
      if (n === 1) tap.current = { t: Date.now(), max: 1, moved: false, start: new Map([[e.pointerId, { x: e.clientX, y: e.clientY }]]) };
      else if (tap.current) { tap.current.max = Math.max(tap.current.max, n); tap.current.start.set(e.pointerId, { x: e.clientX, y: e.clientY }); }
    }
    if (pointers.current.size > 2) return;
    if (pointers.current.size === 2) {
      // start pinch, cancel others
      if (g.current && g.current.k !== "pan") ed().cancelGesture();
      g.current = null;
      setMarquee(null); setDraft(null); setPencil([]);
      const [a, b] = [...pointers.current.values()];
      const r = el.getBoundingClientRect();
      const v = ed().view;
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: v.zoom, cx: (a.x + b.x) / 2 - r.left, cy: (a.y + b.y) / 2 - r.top, px: v.panX, py: v.panY };
      return;
    }
    if (ed().editingText) useEd.setState({ editingText: null });
    const w = toWorld(e.clientX, e.clientY);
    const t = e.target as Element;
    const st = ed();
    const { doc, view } = st;

    if (e.button === 1 || space || tool === "hand") {
      g.current = { k: "pan", sx: e.clientX, sy: e.clientY, px: view.panX, py: view.panY };
      return;
    }
    // rulers
    const ruler = t.closest("[data-ruler]")?.getAttribute("data-ruler") as "x" | "y" | undefined;
    if (ruler) {
      g.current = { k: "guide-new", axis: ruler === "x" ? "y" : "x" };
      return;
    }
    const guideId = t.closest("[data-guide]")?.getAttribute("data-guide");
    if (guideId && !st.ui.guidesLocked && (tool === "select" || tool === "direct")) {
      // Doble clic o doble toque: posición exacta.
      const now = performance.now();
      if (lastGuideTap.current?.id === guideId && now - lastGuideTap.current.t < 380) {
        lastGuideTap.current = null;
        st.setUI({ dialog: "guide", guideEdit: guideId });
        return;
      }
      lastGuideTap.current = { id: guideId, t: now };
      st.beginGesture();
      g.current = { k: "guide-move", id: guideId };
      return;
    }
    const handle = t.closest("[data-handle]")?.getAttribute("data-handle");
    if (handle && tool === "select") {
      st.beginGesture();
      const b = selectionBounds(doc, st.selection)!;
      if (handle === "rot") g.current = { k: "rotate", c: { x: b.x + b.w / 2, y: b.y + b.h / 2 }, a0: Math.atan2(w.y - b.y - b.h / 2, w.x - b.x - b.w / 2), ids: st.selection };
      else g.current = { k: "scale", h: handle, b, ids: st.selection };
      return;
    }
    const grad = t.closest("[data-grad]")?.getAttribute("data-grad");
    if (grad) {
      st.beginGesture();
      g.current = { k: "grad", id: st.selection[0], which: grad };
      return;
    }
    const anchor = t.closest("[data-anchor]");
    if (anchor && tool === "direct") {
      const [id, sub, idx, which] = anchor.getAttribute("data-anchor")!.split(":");
      const s = +sub, i = +idx;
      if (which === "pt") {
        if (AL(e)) {
          // toggle smooth/corner
          toggleSmooth(id, [{ sub: s, idx: i }]);
          return;
        }
        const has = st.anchorSel.some((a) => a.sub === s && a.idx === i);
        const next = SH(e) ? (has ? st.anchorSel.filter((a) => !(a.sub === s && a.idx === i)) : [...st.anchorSel, { sub: s, idx: i }]) : has ? st.anchorSel : [{ sub: s, idx: i }];
        useEd.setState({ anchorSel: next, selection: [id] });
        st.beginGesture();
        g.current = { k: "anchor", start: w, id };
      } else {
        st.beginGesture();
        g.current = { k: "handle", id, sub: s, idx: i, which: which as "in" | "out" };
      }
      return;
    }

    const leaf = hitNode(t);
    switch (tool) {
      case "select":
      case "direct": {
        const id = leaf ? resolveSelectable(leaf, tool === "direct") : null;
        if (!id) {
          g.current = { k: "marquee", start: w, add: SH(e) };
          if (!SH(e)) st.select([]);
          return;
        }
        let ids = st.selection;
        if (SH(e)) ids = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
        else if (!ids.includes(id)) ids = [id];
        if (tool === "direct" && !SH(e)) useEd.setState({ anchorSel: [] });
        useEd.setState({ selection: ids });
        if (!ids.includes(id)) return;
        st.beginGesture();
        moveBase.current = null;
        g.current = { k: "move", start: w, ids, b: selectionBounds(doc, ids) ?? { x: w.x, y: w.y, w: 0, h: 0 }, cands: collectCands(doc, new Set(ids)), moved: false };
        if (AL(e)) {
          let dup: string[] = [];
          st.updateGesture((d) => { dup = duplicate(d as Doc, ids); });
          moveBase.current = ed().doc;
          useEd.setState({ selection: dup });
          (g.current as { ids: string[] }).ids = dup;
        }
        return;
      }
      case "zoom":
        g.current = { k: "zoom-drag", start: w };
        return;
      case "rect": case "rrect": case "ellipse": case "polygon": case "star": case "line": case "artboard": {
        const p = snapPt(w);
        if (tool === "artboard") {
          const ab = doc.artboards.find((a) => w.x >= a.x && w.x <= a.x + a.w && w.y >= a.y && w.y <= a.y + a.h);
          if (ab) {
            st.commit("Activar mesa", (d) => { d.activeArtboard = ab.id; });
            st.beginGesture();
            g.current = { k: "ab-move", id: ab.id, start: w, ab: { ...ab } };
            return;
          }
          g.current = { k: "ab-new", start: p };
          return;
        }
        g.current = { k: "shape", start: p };
        return;
      }
      case "pen": {
        const p = snapPt(w);
        const pts = penRef.current;
        if (pts.length >= 2) {
          const f = toScreen(pts[0]);
          const sp = toScreen(p);
          if (Math.hypot(f.x - sp.x, f.y - sp.y) < 8) {
            finishPen(true);
            return;
          }
        }
        setPen([...pts, P(p.x, p.y)]);
        g.current = { k: "pen", start: p };
        return;
      }
      case "scissors":
        void scissorsClick(w);
        return;
      case "shapebuilder": {
        if (!sb) { st.notify(tt("Selecciona dos o más formas cerradas superpuestas."), "error"); return; }
        const i = regionAt(sb.regions, w.x, w.y);
        if (i < 0) return;
        g.current = { k: "sb", picked: [i], remove: AL(e) };
        setSbPick({ picked: [i], remove: AL(e) });
        return;
      }
      case "pencil": case "brush": case "eraser": case "knife":
        g.current = { k: "pencil", pts: [w], pr: [pressureOf(e.nativeEvent)] };
        setPencil([w]);
        return;
      case "text": {
        if (leaf) {
          const n = find(doc, leaf)?.node;
          if (n?.type === "text" && !isEffectivelyLocked(doc, leaf)) {
            st.select([leaf]);
            useEd.setState({ editingText: leaf });
            return;
          }
        }
        // Clic: texto de punto. Arrastrar: caja de texto con ajuste de línea (se decide al soltar).
        g.current = { k: "textbox", start: w };
        return;
      }
      case "width": {
        // Herramienta Anchura: arrastra sobre un trazado para ensancharlo o estrecharlo en ese punto.
        const n = leaf ? find(doc, leaf)?.node : null;
        if (!n || n.type !== "path" || n.style.stroke.type === "none" || isEffectivelyLocked(doc, n.id)) {
          if (n && n.type !== "path") st.notify(tt("La herramienta Anchura funciona con trazados: convierte la forma en trazado (Objeto › Convertir forma en trazado)."), "error");
          return;
        }
        st.select([n.id]);
        const l = ap(inv(worldM(doc, n.id)), w.x, w.y);
        let best: Sample | null = null, bd = Infinity;
        for (const sm of sampleSubs(n.subs, 1)) for (const q of sm) { const dd = Math.hypot(q.x - l.x, q.y - l.y); if (dd < bd) { bd = dd; best = q; } }
        if (!best) return;
        // Sin perfil todavía: los extremos quedan con el grosor normal y solo cambia la zona arrastrada.
        const ws = n.widths?.length ? [...n.widths].sort((a, b) => a.t - b.t) : [{ t: 0, w: 1 }, { t: 1, w: 1 }];
        let idx = ws.findIndex((q) => Math.abs(q.t - best!.t) < 0.03);
        if (AL(e)) {
          if (idx >= 0) st.commit("Quitar punto de anchura", (d) => { const p = find(d as Doc, n.id)!.node as PathNode; p.widths = ws.filter((_, i) => i !== idx); if (!p.widths.length) delete p.widths; });
          return;
        }
        if (idx < 0) { ws.push({ t: best.t, w: widthAt(ws, best.t) }); ws.sort((a, b) => a.t - b.t); idx = ws.findIndex((q) => q.t === best!.t); }
        st.beginGesture();
        g.current = { k: "width", id: n.id, idx, ws, c: best, sw: n.style.strokeWidth };
        return;
      }
      case "eyedropper": {
        if (!leaf) return;
        const src = find(doc, leaf)?.node;
        if (!src || !isStyled(src)) return st.notify(tt("Ese objeto no tiene apariencia copiable."), "error");
        const s: Style = deepClone(src.style);
        const targets = st.selection;
        if (!targets.length) {
          useEd.setState({ defaultStyle: s });
          st.notify(tt("Apariencia copiada como estilo por defecto."));
          return;
        }
        st.commit("Cuentagotas", (d) => {
          const rec = (n: Node) => {
            if (n.type === "group") n.children.forEach(rec);
            else if (isStyled(n)) {
              n.style = deepClone(s);
              if (n.type === "text" && src.type === "text") Object.assign(n, { font: src.font, size: src.size, weight: src.weight, italic: src.italic, tracking: src.tracking, lineHeight: src.lineHeight });
            }
          };
          targets.forEach((id) => { const f = find(d as Doc, id); if (f) rec(f.node as Node); });
        });
        return;
      }
      case "gradient": {
        const id = leaf ? resolveSelectable(leaf, true) : null;
        if (!id) return st.select([]);
        const n = find(doc, id)!.node;
        st.select([id]);
        if (isStyled(n) && !["linear", "radial", "conic", "free"].includes(n.style.fill.type)) {
          const c0 = n.style.fill.type === "solid" ? n.style.fill.color : "#ffffff";
          st.commit("Aplicar degradado", (d) => {
            const nn = find(d as Doc, id)!.node as Node;
            if (isStyled(nn)) nn.style.fill = { type: "linear", x1: 0, y1: 0.5, x2: 1, y2: 0.5, stops: [{ offset: 0, color: c0, opacity: 1 }, { offset: 1, color: "#1b1b1b", opacity: 1 }] };
          });
        }
        return;
      }
    }
  };

  const onMove = (e: RPE<HTMLDivElement>) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const tp0 = tap.current?.start.get(e.pointerId);
    if (tp0 && Math.hypot(e.clientX - tp0.x, e.clientY - tp0.y) > 12) tap.current!.moved = true;
    if (pointers.current.size > 2) return;
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const p = pinch.current;
      const r = vpRef.current!.getBoundingClientRect();
      const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
      const z = Math.max(0.02, Math.min(64, p.z * (Math.hypot(a.x - b.x, a.y - b.y) / (p.d || 1))));
      const k = z / p.z;
      ed().setView({ zoom: z, panX: cx - (p.cx - p.px) * k, panY: cy - (p.cy - p.py) * k });
      return;
    }
    const w = toWorld(e.clientX, e.clientY);
    useEd.setState({ cursor: w });
    const gg = g.current;
    const st = ed();
    if (!gg) {
      if ((tool === "select" || tool === "direct") && AL(e) && st.selection.length) {
        const leaf = hitNode(document.elementFromPoint(e.clientX, e.clientY));
        const id = leaf ? resolveSelectable(leaf, false) : null;
        const target = id && !st.selection.includes(id) ? id : "__artboard__";
        if (target !== measure) setMeasure(target);
      } else if (measure) setMeasure(null);
      if (tool === "pen" && penRef.current.length) setHover(snapPt(w));
      if (tool === "shapebuilder" && sb) setSbHover(regionAt(sb.regions, w.x, w.y));
      return;
    }
    switch (gg.k) {
      case "pan":
        st.setView({ panX: gg.px + e.clientX - gg.sx, panY: gg.py + e.clientY - gg.sy });
        return;
      case "move": {
        let dx = w.x - gg.start.x, dy = w.y - gg.start.y;
        if (!gg.moved && Math.hypot(dx * st.view.zoom, dy * st.view.zoom) < 3) return;
        gg.moved = true;
        if (SH(e)) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        const th = 6 / st.view.zoom;
        const sx: number[] = [], sy: number[] = [];
        if (st.ui.snapGrid) {
          dx = Math.round((gg.b.x + dx) / st.ui.gridSize) * st.ui.gridSize - gg.b.x;
          dy = Math.round((gg.b.y + dy) / st.ui.gridSize) * st.ui.gridSize - gg.b.y;
        }
        const gx = st.ui.guides ? st.doc.guides.filter((q) => q.axis === "x").map((q) => q.pos) : [];
        const gy = st.ui.guides ? st.doc.guides.filter((q) => q.axis === "y").map((q) => q.pos) : [];
        const cx = [...gx, ...(st.ui.snapObjects ? gg.cands.xs : [])];
        const cy = [...gy, ...(st.ui.snapObjects ? gg.cands.ys : [])];
        const fit = (vals: number[], cands: number[], out: number[]) => {
          let best: number | null = null, bd = th;
          for (const v of vals) for (const c of cands) if (Math.abs(c - v) < bd) { bd = Math.abs(c - v); best = c - v; }
          if (best != null) { for (const v of vals) for (const c of cands) if (Math.abs(c - v - best) < 0.01) out.push(c); }
          return best ?? 0;
        };
        const b = gg.b;
        dx += fit([b.x + dx, b.x + b.w / 2 + dx, b.x + b.w + dx], cx, sx);
        dy += fit([b.y + dy, b.y + b.h / 2 + dy, b.y + b.h + dy], cy, sy);
        setSmart({ x: sx, y: sy });
        const M = tr(dx, dy);
        const ids = gg.ids;
        const baseDoc = moveBase.current ?? st.gestureStart!;
        useEd.setState({ doc: produce(baseDoc, (d) => { ids.forEach((id) => applyWorld(d as Doc, id, M)); }) });
        return;
      }
      case "scale": {
        const b = gg.b;
        const h = gg.h;
        const alt = AL(e);
        const ax = h.includes("w") ? b.x + b.w : h.includes("e") ? b.x : b.x + b.w / 2;
        const ay = h.includes("n") ? b.y + b.h : h.includes("s") ? b.y : b.y + b.h / 2;
        const ox = alt ? b.x + b.w / 2 : ax, oy = alt ? b.y + b.h / 2 : ay;
        const hx = h.includes("w") ? b.x : b.x + b.w, hy = h.includes("n") ? b.y : b.y + b.h;
        let sx = h.includes("e") || h.includes("w") ? (w.x - ox) / (hx - ox || 1) : 1;
        let sy = h.includes("n") || h.includes("s") ? (w.y - oy) / (hy - oy || 1) : 1;
        if (SH(e)) {
          const s = h.length === 2 ? (Math.abs(sx) > Math.abs(sy) ? sx : sy) : h === "n" || h === "s" ? sy : sx;
          sx = Math.sign(sx || 1) * Math.abs(s);
          sy = Math.sign(sy || 1) * Math.abs(s);
          if (h.length === 1) { sx = Math.abs(s) * (h === "e" || h === "w" ? Math.sign(sx) : 1); sy = Math.abs(s) * (h === "n" || h === "s" ? Math.sign(sy) : 1); }
        }
        if (Math.abs(sx) < 0.001) sx = 0.001;
        if (Math.abs(sy) < 0.001) sy = 0.001;
        const M = sc(sx, sy, ox, oy);
        st.updateGesture((d) => gg.ids.forEach((id) => applyWorld(d as Doc, id, M)));
        return;
      }
      case "rotate": {
        let a = ((Math.atan2(w.y - gg.c.y, w.x - gg.c.x) - gg.a0) * 180) / Math.PI;
        if (SH(e)) a = Math.round(a / 15) * 15;
        const M = rot(a, gg.c.x, gg.c.y);
        st.updateGesture((d) => gg.ids.forEach((id) => applyWorld(d as Doc, id, M)));
        return;
      }
      case "marquee":
      case "zoom-drag":
        setMarquee(norm(gg.start, w));
        return;
      case "shape": {
        const p = snapPt(w);
        if (tool === "line") {
          let q = p;
          if (SH(e)) {
            const ang = Math.round(Math.atan2(p.y - gg.start.y, p.x - gg.start.x) / (Math.PI / 4)) * (Math.PI / 4);
            const len = Math.hypot(p.x - gg.start.x, p.y - gg.start.y);
            q = { x: gg.start.x + Math.cos(ang) * len, y: gg.start.y + Math.sin(ang) * len };
          }
          setLineDraft([gg.start, q]);
          return;
        }
        setDraft(shapeRect(gg.start, p, SH(e), AL(e)));
        return;
      }
      case "ab-new":
        setDraft(norm(gg.start, snapPt(w)));
        return;
      case "ab-move": {
        const dx = w.x - gg.start.x, dy = w.y - gg.start.y;
        st.updateGesture((d) => {
          const a = d.artboards.find((x) => x.id === gg.id)!;
          a.x = Math.round(gg.ab.x + dx);
          a.y = Math.round(gg.ab.y + dy);
        });
        return;
      }
      case "pen": {
        const dx = w.x - gg.start.x, dy = w.y - gg.start.y;
        if (Math.hypot(dx, dy) * st.view.zoom < 3) return;
        setPen((pts) => {
          const c = [...pts];
          const last = c[c.length - 1];
          const hox = AL(e) ? dx : dx, hoy = dy;
          c[c.length - 1] = { ...last, hox, hoy, hix: AL(e) ? last.hix : -dx, hiy: AL(e) ? last.hiy : -dy, smooth: !AL(e) };
          return c;
        });
        return;
      }
      case "textbox":
        setDraft({ x: Math.min(gg.start.x, w.x), y: Math.min(gg.start.y, w.y), w: Math.abs(w.x - gg.start.x), h: Math.abs(w.y - gg.start.y) });
        return;
      case "pencil": {
        // Con Apple Pencil llegan muchos más puntos agrupados: se usan todos para un trazo fino.
        const evs = (e.nativeEvent.getCoalescedEvents?.() ?? []) as PointerEvent[];
        // Estabilizador: cada punto avanza solo una parte hacia el puntero (como una cuerda), y se filtra el temblor.
        const stab = tool === "pencil" || tool === "brush" ? st.toolParams.stabilizer : 0;
        const a = 1 / (1 + stab * 0.9);
        for (const ce of evs.length ? evs : [e.nativeEvent]) {
          const raw = toWorld(ce.clientX, ce.clientY);
          const last = gg.pts[gg.pts.length - 1];
          gg.pts.push(stab ? { x: last.x + (raw.x - last.x) * a, y: last.y + (raw.y - last.y) * a } : raw);
          gg.pr.push(pressureOf(ce));
        }
        setPencil([...gg.pts]);
        return;
      }
      case "sb": {
        if (!sb) return;
        const i = regionAt(sb.regions, w.x, w.y);
        if (i >= 0 && !gg.picked.includes(i)) { gg.picked.push(i); setSbPick({ picked: [...gg.picked], remove: gg.remove }); }
        return;
      }
      case "width": {
        const l = ap(inv(worldM(st.gestureStart!, gg.id)), w.x, w.y);
        const dist = Math.abs((l.x - gg.c.x) * gg.c.nx + (l.y - gg.c.y) * gg.c.ny);
        const val = Math.round(Math.min(20, (2 * dist) / (gg.sw || 1)) * 100) / 100;
        st.updateGesture((d) => {
          const p = find(d as Doc, gg.id)?.node;
          if (p?.type === "path") p.widths = gg.ws.map((q, i) => (i === gg.idx ? { ...q, w: val } : q));
        });
        return;
      }
      case "anchor": {
        const W = worldM(st.gestureStart!, gg.id);
        const dl = apv(inv(W), w.x - gg.start.x, w.y - gg.start.y);
        const refs = st.anchorSel;
        st.updateGesture((d) => {
          const n = find(d as Doc, gg.id)?.node;
          if (n?.type !== "path") return;
          refs.forEach((r) => { const p = n.subs[r.sub]?.pts[r.idx]; if (p) { p.x += dl.x; p.y += dl.y; } });
        });
        return;
      }
      case "handle": {
        const W = worldM(st.doc, gg.id);
        const l = ap(inv(W), w.x, w.y);
        st.updateGesture((d) => {
          const n = find(d as Doc, gg.id)?.node;
          if (n?.type !== "path") return;
          const p = n.subs[gg.sub].pts[gg.idx];
          const hx = l.x - p.x, hy = l.y - p.y;
          if (AL(e)) p.smooth = false;
          if (gg.which === "out") { p.hox = hx; p.hoy = hy; } else { p.hix = hx; p.hiy = hy; }
          if (p.smooth) {
            const len = gg.which === "out" ? Math.hypot(p.hix, p.hiy) : Math.hypot(p.hox, p.hoy);
            const dl = Math.hypot(hx, hy) || 1;
            if (gg.which === "out") { p.hix = (-hx / dl) * len; p.hiy = (-hy / dl) * len; } else { p.hox = (-hx / dl) * len; p.hoy = (-hy / dl) * len; }
          }
        });
        return;
      }
      case "grad": {
        const f = find(st.doc, gg.id);
        if (!f) return;
        const W = mul(f.parentM, f.node.m);
        const lb = localBounds(f.node)!;
        const l = ap(inv(W), w.x, w.y);
        const u = (l.x - lb.x) / (lb.w || 1), v = (l.y - lb.y) / (lb.h || 1);
        st.updateGesture((d) => {
          const n = find(d as Doc, gg.id)?.node;
          if (!n || !isStyled(n)) return;
          const fl = n.style.fill;
          if (fl.type === "linear") { if (gg.which === "a") { fl.x1 = u; fl.y1 = v; } else { fl.x2 = u; fl.y2 = v; } }
          if (fl.type === "radial") { if (gg.which === "a") { fl.cx = u; fl.cy = v; } else fl.r = Math.max(0.01, Math.hypot(u - fl.cx, v - fl.cy)); }
          if (fl.type === "conic") { if (gg.which === "a") { fl.cx = u; fl.cy = v; } else fl.angle = Math.round((Math.atan2((v - fl.cy) * lb.h, (u - fl.cx) * lb.w) * 180) / Math.PI + 90); }
          if (fl.type === "free" && gg.which.startsWith("f")) { const q = fl.points[+gg.which.slice(1)]; if (q) { q.x = u; q.y = v; } }
        });
        return;
      }
      case "guide-new": {
        const pos = snapGuide(st.doc, gg.axis, gg.axis === "x" ? w.x : w.y, st.view.zoom);
        setGuideDraft({ axis: gg.axis, pos });
        { const vr = vpRef.current!.getBoundingClientRect(); setGuideTip({ axis: gg.axis, pos, cx: e.clientX - vr.left, cy: e.clientY - vr.top }); }
        return;
      }
      case "guide-move": {
        const axis = st.doc.guides.find((x) => x.id === gg.id)?.axis ?? "x";
        const pos = snapGuide(st.doc, axis, axis === "x" ? w.x : w.y, st.view.zoom);
        st.updateGesture((d) => {
          const q = d.guides.find((x) => x.id === gg.id);
          if (q) q.pos = pos;
        });
        { const vr = vpRef.current!.getBoundingClientRect(); setGuideTip({ axis, pos, cx: e.clientX - vr.left, cy: e.clientY - vr.top }); }
        return;
      }
    }
  };

  const onUp = async (e: RPE<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (tap.current && pointers.current.size === 0) {
      const t = tap.current;
      tap.current = null;
      if (t.max >= 2 && !t.moved && Date.now() - t.t < 350) {
        pinch.current = null;
        if (t.max === 2) ed().undo(); else ed().redo();
        ed().notify(t.max === 2 ? tt("Deshacer") : tt("Rehacer"));
        return;
      }
    }
    if (pointers.current.size >= 2) return;
    if (pinch.current) {
      if (pointers.current.size < 2) pinch.current = null;
      return;
    }
    const gg = g.current;
    g.current = null;
    setSmart({ x: [], y: [] });
    if (!gg) return;
    const st = ed();
    const w = toWorld(e.clientX, e.clientY);
    const r = vpRef.current!.getBoundingClientRect();
    const onRuler = e.clientX - r.left - (st.ui.rulerL ?? 0) < 20 || e.clientY - r.top - (st.ui.rulerT ?? 0) < 20;
    if (gg.k === "guide-move" || gg.k === "guide-new") setGuideTip(null);
    switch (gg.k) {
      case "textbox": {
        setDraft(null);
        const z = st.view.zoom;
        const boxW = Math.abs(w.x - gg.start.x);
        const isBox = boxW * z > 8;
        const x0 = isBox ? Math.min(gg.start.x, w.x) : gg.start.x;
        const y0 = isBox ? Math.min(gg.start.y, w.y) : gg.start.y - 19;
        const id = uid("t");
        const fill = st.defaultStyle.fill.type === "none" ? { type: "solid" as const, color: "#1b1b1b" } : st.defaultStyle.fill;
        const ok = insertNode(
          { id, type: "text", name: isBox ? "Caja de texto" : "Texto", visible: true, locked: false, opacity: 1, m: [1, 0, 0, 1, x0, y0], text: isBox ? "Escribe aquí: las líneas se ajustan a la anchura de la caja." : "Texto", font: "IBM Plex Sans", size: 24, weight: 400, italic: false, lineHeight: 1.2, tracking: 0, align: "left", style: { ...st.defaultStyle, fill, stroke: { type: "none" } }, ...(isBox ? { box: boxW } : {}) },
          isBox ? "Caja de texto" : "Texto nuevo",
        );
        if (ok) useEd.setState({ editingText: id });
        return;
      }
      case "sb": {
        setSbPick(null);
        if (!sb) return;
        applyShapeBuild(sb.ids, shapeBuildResult(sb.regions, gg.picked, gg.remove), gg.remove);
        return;
      }
      case "move":
        if (!gg.moved) st.cancelGesture();
        else st.endGesture(moveBase.current ? "Duplicar y mover" : "Mover");
        return;
      case "scale": st.endGesture("Escalar"); return;
      case "rotate": st.endGesture("Rotar"); return;
      case "width": st.endGesture("Anchura del trazo"); return;
      case "anchor": st.endGesture("Mover nodos"); return;
      case "handle": st.endGesture("Editar manejador"); return;
      case "grad": st.endGesture("Editar degradado"); return;
      case "ab-move": st.endGesture("Mover mesa de trabajo"); return;
      case "guide-move":
        if (onRuler) {
          st.updateGesture((d) => { d.guides = d.guides.filter((q) => q.id !== gg.id); });
          st.endGesture("Eliminar guía");
        } else st.endGesture("Mover guía");
        return;
      case "guide-new":
        setGuideDraft(null);
        if (!onRuler) {
          const pos = snapGuide(st.doc, gg.axis, gg.axis === "x" ? w.x : w.y, st.view.zoom);
          st.commit("Nueva guía", (d) => { d.guides.push({ id: uid("gd"), axis: gg.axis, pos }); });
          if (!st.ui.guides) st.setUI({ guides: true });
        }
        return;
      case "marquee": {
        setMarquee(null);
        const m = norm(gg.start, w);
        if (m.w * st.view.zoom < 2 && m.h * st.view.zoom < 2) return;
        const hits: string[] = [];
        if (tool === "direct") {
          // select anchors inside marquee for the selected/visible paths
          walk(st.doc, (n) => {
            if (n.type !== "path" || isEffectivelyLocked(st.doc, n.id)) return;
            const W = worldM(st.doc, n.id);
            const refs = n.subs.flatMap((s, si) => s.pts.map((p, pi) => ({ p: ap(W, p.x, p.y), sub: si, idx: pi }))).filter((a) => a.p.x >= m.x && a.p.x <= m.x + m.w && a.p.y >= m.y && a.p.y <= m.y + m.h);
            if (refs.length && !hits.length) { hits.push(n.id); useEd.setState({ anchorSel: refs.map(({ sub, idx }) => ({ sub, idx })) }); }
          });
          if (hits.length) { useEd.setState({ selection: hits }); return; }
        }
        const iso = isoGroup(st.doc);
        for (const l of iso ? [{ visible: true, locked: false, children: iso.children }] : st.doc.layers) {
          if (!l.visible || l.locked) continue;
          for (const n of l.children) {
            if (!n.visible || n.locked) continue;
            const b = worldBounds(st.doc, n.id);
            if (b && b.x < m.x + m.w && m.x < b.x + b.w && b.y < m.y + m.h && m.y < b.y + b.h) hits.push(n.id);
          }
        }
        useEd.setState({ selection: gg.add ? [...new Set([...st.selection, ...hits])] : hits, anchorSel: [] });
        return;
      }
      case "zoom-drag": {
        setMarquee(null);
        const m = norm(gg.start, w);
        const rr = vpRef.current!.getBoundingClientRect();
        if (m.w * st.view.zoom > 8) {
          const z = Math.min(64, Math.min(rr.width / m.w, rr.height / m.h) * 0.9);
          st.setView({ zoom: z, panX: rr.width / 2 - (m.x + m.w / 2) * z, panY: rr.height / 2 - (m.y + m.h / 2) * z });
        } else zoomTo(st.view.zoom * (AL(e) ? 1 / 1.5 : 1.5), e.clientX - rr.left, e.clientY - rr.top);
        return;
      }
      case "ab-new": {
        const d = draft;
        setDraft(null);
        if (d && d.w > 4 && d.h > 4) {
          const id = uid("ab");
          st.commit("Nueva mesa de trabajo", (doc) => {
            doc.artboards.push({ id, name: `Mesa de trabajo ${doc.artboards.length + 1}`, x: Math.round(d.x), y: Math.round(d.y), w: Math.round(d.w), h: Math.round(d.h) });
            doc.activeArtboard = id;
          });
        }
        return;
      }
      case "shape": {
        const d = draft;
        const ld = lineDraft;
        setDraft(null);
        setLineDraft(null);
        const ds = st.defaultStyle;
        const base = { visible: true, locked: false, opacity: 1 };
        if (tool === "line") {
          const [a, b] = ld ?? [gg.start, gg.start];
          if (Math.hypot(a.x - b.x, a.y - b.y) < 1) return;
          insertNode({ ...base, id: uid("p"), type: "path", name: "Línea", m: [1, 0, 0, 1, 0, 0], fillRule: "nonzero", subs: [{ closed: false, pts: [P(a.x, a.y), P(b.x, b.y)] }], style: { ...ds, fill: { type: "none" }, stroke: ds.stroke.type === "none" ? { type: "solid", color: "#1b1b1b" } : ds.stroke } }, "Línea");
          return;
        }
        const rr = d && d.w > 1 && d.h > 1 ? d : { x: gg.start.x, y: gg.start.y, w: 100, h: 100 };
        const m: [number, number, number, number, number, number] = [1, 0, 0, 1, rr.x, rr.y];
        const style = deepClone(ds);
        const tp = st.toolParams;
        const n: Node =
          tool === "rect" || tool === "rrect"
            ? { ...base, id: uid("r"), type: "rect", name: tool === "rrect" ? "Rectángulo redondeado" : "Rectángulo", m, w: rr.w, h: rr.h, rx: tool === "rrect" ? tp.radius : 0, style }
            : tool === "ellipse"
              ? { ...base, id: uid("e"), type: "ellipse", name: "Elipse", m, w: rr.w, h: rr.h, style }
              : tool === "polygon"
                ? { ...base, id: uid("pg"), type: "polygon", name: "Polígono", m, w: rr.w, h: rr.h, sides: tp.sides, style }
                : { ...base, id: uid("s"), type: "star", name: "Estrella", m, w: rr.w, h: rr.h, points: tp.points, inner: tp.inner, style };
        insertNode(n, n.name);
        return;
      }
      case "pencil": {
        const pts = gg.pts;
        setPencil([]);
        if (tool === "eraser") return void eraseAlong(pts);
        if (tool === "knife") return void knifeAlong(pts);
        const tp = st.toolParams;
        if (tool === "brush" && tp.brushMode === "variable") {
          const ds = st.defaultStyle;
          const fill = ds.stroke.type === "none" ? (ds.fill.type === "none" ? { type: "solid" as const, color: "#1b1b1b" } : ds.fill) : ds.stroke;
          const [{ brushOutline }, { brushTexture }] = await Promise.all([import("./brushOps"), import("./brushTexture")]);
          const subs = await brushOutline(pts.map((q, i) => ({ ...q, p: gg.pr[i] ?? 1 })), tp.brushSize, tp.brushTaper, 0.5 / st.view.zoom);
          if (!subs.length) return;
          const texture = brushTexture(tp.brushTexture, tp.brushSize);
          insertNode({
            id: uid("p"), type: "path", name: "Pincelada", visible: true, locked: false, opacity: 1, m: [1, 0, 0, 1, 0, 0], fillRule: "nonzero", subs,
            ...(texture && { fx: { texture } }),
            style: { ...ds, fill, stroke: { type: "none" }, strokeWidth: 0, dash: [] },
          }, "Pincel");
          return;
        }
        if (pts.length < 2) return;
        const sub = await simplifyPoints(pts, st.toolParams.smooth / st.view.zoom);
        const ds = st.defaultStyle;
        const brush = tool === "brush";
        const stroke = ds.stroke.type === "none" ? (ds.fill.type === "none" ? { type: "solid" as const, color: "#1b1b1b" } : ds.fill) : ds.stroke;
        const closeIt = Math.hypot(pts[0].x - pts.at(-1)!.x, pts[0].y - pts.at(-1)!.y) * st.view.zoom < 6 && pts.length > 8;
        insertNode(
          {
            id: uid("p"), type: "path", name: brush ? "Pincelada" : "Trazo a mano", visible: true, locked: false, opacity: 1, m: [1, 0, 0, 1, 0, 0], fillRule: "nonzero",
            subs: [{ ...sub, closed: closeIt }],
            ...(brush && tp.brushTexture !== "none" && { fx: { texture: (await import("./brushTexture")).brushTexture(tp.brushTexture, tp.brushSize)! } }),
            style: { ...ds, fill: { type: "none" }, stroke, strokeWidth: brush ? st.toolParams.brushSize : ds.strokeWidth || 1, cap: brush ? "round" : ds.cap, join: brush ? "round" : ds.join },
          },
          brush ? "Pincel" : "Lápiz",
        );
        return;
      }
    }
  };

  const onDouble = (e: React.MouseEvent) => {
    const st = ed();
    // Con la captura del puntero el destino del doble clic puede ser el lienzo: se busca lo que hay bajo el cursor.
    const leaf = hitNode(e.target) ?? hitNode(document.elementFromPoint(e.clientX, e.clientY));
    if (tool === "select" && st.isolate && (!leaf || !resolveSelectable(leaf, false))) return exitIsolation();
    if (!leaf || isEffectivelyLocked(st.doc, leaf)) return;
    const n = find(st.doc, leaf)!.node;
    if (n.type === "text" && (tool === "select" || tool === "direct")) {
      st.select([leaf]);
      useEd.setState({ editingText: leaf });
      return;
    }
    if (tool === "select") {
      const id = resolveSelectable(leaf, false);
      if (id && find(st.doc, id)?.node.type === "group") return enterIsolation(id);
    }
    if (tool === "direct" && n.type === "path") {
      const W = worldM(st.doc, leaf);
      const w = toWorld(e.clientX, e.clientY);
      const l = ap(inv(W), w.x, w.y);
      const near = nearestOnSubs(n.subs, l.x, l.y);
      if (near.sub < 0 || near.t < 0.01 || near.t > 0.99) return;
      st.commit("Añadir nodo", (d) => {
        const p = find(d as Doc, leaf)!.node as PathNode;
        const s = p.subs[near.sub];
        const b = (near.seg + 1) % s.pts.length;
        const { na, mid, nb } = splitSegment(s.pts[near.seg], s.pts[b], near.t);
        s.pts[near.seg] = na;
        s.pts[b] = nb;
        s.pts.splice(near.seg + 1, 0, mid);
      });
      useEd.setState({ anchorSel: [{ sub: near.sub, idx: near.seg + 1 }] });
    }
  };

  /* ---------- overlay data ---------- */
  const selBounds = useMemo(() => (selection.length ? selectionBounds(doc, selection) : null), [doc, selection]);
  const z = view.zoom;
  const S = (p: XY) => ({ x: p.x * z + view.panX, y: p.y * z + view.panY });
  const cursor = space || tool === "hand" ? (g.current?.k === "pan" ? "grabbing" : "grab") : TOOL_CURSOR[tool] ?? "default";
  const activeLayer = doc.layers.find((l) => l.id === doc.activeLayer);
  const selColor = "var(--selection)";

  const directPaths = tool === "direct" || tool === "pen"
    ? selection.map((id) => find(doc, id)).filter((f) => f && f.node.type === "path") as { node: PathNode; parentM: [number, number, number, number, number, number] }[]
    : [];

  const gradTarget = tool === "gradient" && selection.length === 1 ? find(doc, selection[0]) : null;

  return (
    <div
      ref={vpRef}
      className="vs-canvas relative h-full w-full overflow-hidden"
      style={{ cursor, touchAction: "none" }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onDoubleClick={onDouble}
      onContextMenu={(e) => e.preventDefault()}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(SYMBOL_MIME)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
      onDrop={(e) => { const ref = e.dataTransfer.getData(SYMBOL_MIME); if (ref) { e.preventDefault(); e.stopPropagation(); placeSymbol(ref, toWorld(e.clientX, e.clientY)); } }}
    >
      {iso && (
        <div className="vs-iso-bar absolute left-1/2 top-7 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-[var(--panel)] px-3 py-1 text-[12px] shadow" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          <span className="vs-muted">{tt("Aislado:")}</span><strong className="max-w-[220px] truncate">{iso.name}</strong>
          <button className="vs-btn" onClick={() => exitIsolation()}>{tt("Salir")}</button>
        </div>
      )}
      <svg className="absolute inset-0 h-full w-full select-none" style={{ "--outline-ink": "var(--foreground-art)" } as React.CSSProperties}>
        <defs>
          <pattern id="vs-checker" width="16" height="16" patternUnits="userSpaceOnUse">
            <rect width="16" height="16" fill="#fff" />
            <rect width="8" height="8" fill="#e3e3e3" />
            <rect x="8" y="8" width="8" height="8" fill="#e3e3e3" />
          </pattern>
          <pattern id="vs-grid" width={ui.gridSize} height={ui.gridSize} patternUnits="userSpaceOnUse">
            <path d={`M${ui.gridSize} 0H0V${ui.gridSize}`} fill="none" stroke="var(--grid-line)" strokeWidth={1 / z} />
          </pattern>
        </defs>
        <g transform={`translate(${view.panX} ${view.panY}) scale(${z})`}>
          {doc.artboards.map((a) => (
            <g key={a.id}>
              <rect x={a.x} y={a.y} width={a.w} height={a.h} fill={ui.checker ? "url(#vs-checker)" : "#fff"} className="vs-artboard" />
              <rect x={a.x} y={a.y} width={a.w} height={a.h} fill="none" stroke={a.id === doc.activeArtboard ? "var(--foreground)" : "var(--border)"} strokeWidth={1 / z} />
              <text x={a.x} y={a.y - 6 / z} fontSize={11 / z} fill="var(--muted-foreground)" style={{ fontFamily: "var(--font-ui)" }}>{a.name}</text>
            </g>
          ))}
          {ui.guides && doc.artboards.map((a) => {
            const { cols, rows } = layoutCells(a);
            if (!cols.length) return null;
            return (
              <g key={`lg-${a.id}`} pointerEvents="none">
                {cols.map((c, i) => <rect key={`c${i}`} x={c.x} y={a.y} width={c.w} height={a.h} fill="var(--layout-grid, rgba(229,72,77,.07))" />)}
                {rows.map((r, i) => <rect key={`r${i}`} x={a.x} y={r.y} width={a.w} height={r.h} fill="var(--layout-grid-row, rgba(62,99,221,.06))" />)}
              </g>
            );
          })}
          <g data-proof={ui.proof || undefined}>
          {iso ? (
            <>
              {/* Aislado: el resto del documento se ve atenuado y no responde; el grupo se dibuja encima. */}
              <g data-art-base pointerEvents="none" opacity={0.3}>
                <style>{`[data-art-base] [data-node-id="${iso.id}"]{visibility:hidden}`}</style>
                <DocArt doc={ui.proof ? proofDoc(doc) : doc} ctx={{ outline: ui.outline, interactive: false, zoom: z }} />
              </g>
              <g data-art transform={matStr(find(doc, iso.id)!.parentM)}>
                <ArtNode node={{ ...(ui.proof ? proofDoc(iso) : iso), visible: true }} ctx={{ outline: ui.outline, interactive: true, zoom: z }} />
              </g>
            </>
          ) : (
            <g data-art>
              <DocArt doc={ui.proof ? proofDoc(doc) : doc} ctx={{ outline: ui.outline, interactive: true, zoom: z }} />
            </g>
          )}
          </g>
          {sb && sb.regions.map((r, i) => {
            const on = sbPick ? sbPick.picked.includes(i) : i === sbHover;
            return (
              <path key={i} d={r.d} pointerEvents="none" fill={on ? (sbPick?.remove ? "#e5484d" : "var(--selection)") : "none"} fillOpacity={0.35}
                stroke="var(--selection)" strokeWidth={1 / z} strokeDasharray={`${4 / z} ${3 / z}`} />
            );
          })}
          {ui.grid && <rect x={-1e5} y={-1e5} width={2e5} height={2e5} fill="url(#vs-grid)" pointerEvents="none" />}
        </g>

        {/* screen-space overlays */}
        {tool === "width" && <WidthMarks doc={doc} ids={selection} S={S} />}
        {measure && selBounds && (() => {
          const B = measure === "__artboard__"
            ? doc.artboards.find((a) => selBounds.x < a.x + a.w && a.x < selBounds.x + selBounds.w && selBounds.y < a.y + a.h && a.y < selBounds.y + selBounds.h) ?? doc.artboards.find((a) => a.id === doc.activeArtboard)
            : worldBounds(doc, measure);
          return B ? <Measures A={selBounds} B={B} S={S} /> : null;
        })()}
        <g>
          {ui.guides && doc.guides.map((q) => {
            const s = q.axis === "x" ? q.pos * z + view.panX : q.pos * z + view.panY;
            return q.axis === "x" ? (
              <g key={q.id} data-guide={q.id} style={{ cursor: ui.guidesLocked ? undefined : "ew-resize", pointerEvents: ui.guidesLocked ? "none" : undefined }}>
                <line x1={s} x2={s} y1={0} y2="100%" stroke="transparent" strokeWidth={coarse ? 22 : 7} />
                <line x1={s} x2={s} y1={0} y2="100%" stroke="var(--guide)" strokeWidth={1} />
              </g>
            ) : (
              <g key={q.id} data-guide={q.id} style={{ cursor: ui.guidesLocked ? undefined : "ns-resize", pointerEvents: ui.guidesLocked ? "none" : undefined }}>
                <line y1={s} y2={s} x1={0} x2="100%" stroke="transparent" strokeWidth={coarse ? 22 : 7} />
                <line y1={s} y2={s} x1={0} x2="100%" stroke="var(--guide)" strokeWidth={1} />
              </g>
            );
          })}
          {guideDraft && (guideDraft.axis === "x"
            ? <line x1={guideDraft.pos * z + view.panX} x2={guideDraft.pos * z + view.panX} y1={0} y2="100%" stroke="var(--guide)" strokeDasharray="4 3" />
            : <line y1={guideDraft.pos * z + view.panY} y2={guideDraft.pos * z + view.panY} x1={0} x2="100%" stroke="var(--guide)" strokeDasharray="4 3" />)}
          {guideTip && (() => {
            const ab = doc.artboards.find((a) => a.id === doc.activeArtboard) ?? doc.artboards[0];
            const rel = Math.round((guideTip.pos - (ab ? (guideTip.axis === "x" ? ab.x : ab.y) : 0)) * 10) / 10;
            const label = `${guideTip.axis === "x" ? "X" : "Y"} ${rel}`;
            const tx = guideTip.cx + (coarse ? 26 : 14), ty = guideTip.cy - (coarse ? 34 : 18);
            return (
              <g pointerEvents="none" style={{ fontFamily: "var(--font-mono)" }}>
                <rect x={tx} y={ty - 13} width={label.length * 7 + 14} height={20} rx={6} fill="var(--guide)" />
                <text x={tx + 7} y={ty + 1} fontSize={11} fill="white">{label}</text>
              </g>
            );
          })()}
          {smart.x.map((x, i) => <line key={`sx${i}`} x1={x * z + view.panX} x2={x * z + view.panX} y1={0} y2="100%" stroke="var(--smart)" strokeWidth={1} />)}
          {smart.y.map((y, i) => <line key={`sy${i}`} y1={y * z + view.panY} y2={y * z + view.panY} x1={0} x2="100%" stroke="var(--smart)" strokeWidth={1} />)}

          {/* selection */}
          {selection.map((id) => {
            const b = worldBounds(doc, id);
            if (!b || selection.length === 1) return null;
            const p = S(b);
            return <rect key={id} x={p.x} y={p.y} width={b.w * z} height={b.h * z} fill="none" stroke={selColor} strokeWidth={1} opacity={0.6} pointerEvents="none" />;
          })}
          {selBounds && (tool === "select" || tool === "eyedropper" || tool === "text") && !editingText && (() => {
            const p = S(selBounds);
            const w = selBounds.w * z, h = selBounds.h * z;
            const pos: Record<string, XY> = { nw: { x: 0, y: 0 }, n: { x: w / 2, y: 0 }, ne: { x: w, y: 0 }, e: { x: w, y: h / 2 }, se: { x: w, y: h }, s: { x: w / 2, y: h }, sw: { x: 0, y: h }, w: { x: 0, y: h / 2 } };
            const cur: Record<string, string> = { nw: "nwse", se: "nwse", ne: "nesw", sw: "nesw", n: "ns", s: "ns", e: "ew", w: "ew" };
            return (
              <g transform={`translate(${p.x} ${p.y})`}>
                <rect width={w} height={h} fill="none" stroke={selColor} strokeWidth={1} pointerEvents="none" />
                {tool === "select" && (
                  <>
                    <line x1={w / 2} x2={w / 2} y1={0} y2={-22} stroke={selColor} pointerEvents="none" />
                    <circle data-handle="rot" cx={w / 2} cy={-24} r={5} fill="var(--panel)" stroke={selColor} style={{ cursor: "grab" }}>
                      <title>{tt("Rotar (Shift: pasos de 15°)")}</title>
                    </circle>
                    {HANDLES.map((k) => (
                      <rect key={k} data-handle={k} x={pos[k].x - 4} y={pos[k].y - 4} width={8} height={8} fill="var(--panel)" stroke={selColor} style={{ cursor: `${cur[k]}-resize` }} />
                    ))}
                  </>
                )}
              </g>
            );
          })()}

          {/* direct selection anchors */}
          {directPaths.map(({ node, parentM }) => {
            const W = mul(parentM, node.m);
            const sm = mul([z, 0, 0, z, view.panX, view.panY], W);
            return (
              <g key={node.id}>
                <path d={subsToD(node.subs)} transform={matStr(sm)} fill="none" stroke={selColor} strokeWidth={1} vectorEffect="non-scaling-stroke" pointerEvents="none" />
                {node.subs.map((s, si) => s.pts.map((pt, pi) => {
                  const a = ap(sm, pt.x, pt.y);
                  const selA = anchorSel.some((r) => r.sub === si && r.idx === pi);
                  const hi = ap(sm, pt.x + pt.hix, pt.y + pt.hiy);
                  const ho = ap(sm, pt.x + pt.hox, pt.y + pt.hoy);
                  const showH = selA && tool === "direct";
                  return (
                    <g key={`${si}-${pi}`}>
                      {showH && (pt.hix || pt.hiy) ? (<><line x1={a.x} y1={a.y} x2={hi.x} y2={hi.y} stroke={selColor} pointerEvents="none" /><circle data-anchor={`${node.id}:${si}:${pi}:in`} cx={hi.x} cy={hi.y} r={4} fill={selColor} style={{ cursor: "move" }} /></>) : null}
                      {showH && (pt.hox || pt.hoy) ? (<><line x1={a.x} y1={a.y} x2={ho.x} y2={ho.y} stroke={selColor} pointerEvents="none" /><circle data-anchor={`${node.id}:${si}:${pi}:out`} cx={ho.x} cy={ho.y} r={4} fill={selColor} style={{ cursor: "move" }} /></>) : null}
                      <rect data-anchor={`${node.id}:${si}:${pi}:pt`} x={a.x - 4} y={a.y - 4} width={8} height={8} fill={selA ? selColor : "var(--panel)"} stroke={selColor} style={{ cursor: "move" }}>
                        <title>{tt("Nodo · Alt+clic: suave/esquina · Doble clic en el trazado: añadir nodo")}</title>
                      </rect>
                    </g>
                  );
                }))}
              </g>
            );
          })}

          {/* gradient handles */}
          {gradTarget && isStyled(gradTarget.node) && ["linear", "radial", "conic", "free"].includes(gradTarget.node.style.fill.type) && (() => {
            const n = gradTarget.node;
            const fl = n.style.fill;
            const lb = localBounds(n)!;
            const W = mul([z, 0, 0, z, view.panX, view.panY], mul(gradTarget.parentM, n.m));
            const L = (u: number, v: number) => ap(W, lb.x + u * lb.w, lb.y + v * lb.h);
            if (fl.type === "free")
              return (
                <g>
                  {fl.points.map((q, i) => { const c = L(q.x, q.y); return <circle key={i} data-grad={`f${i}`} cx={c.x} cy={c.y} r={7} fill={q.color} stroke="var(--panel)" strokeWidth={2} style={{ cursor: "move" }}><title>{tt("Punto de color")} {i + 1}</title></circle>; })}
                </g>
              );
            if (fl.type !== "linear" && fl.type !== "radial" && fl.type !== "conic") return null;
            const a = fl.type === "linear" ? L(fl.x1, fl.y1) : L(fl.cx, fl.cy);
            let b: { x: number; y: number };
            if (fl.type === "linear") b = L(fl.x2, fl.y2);
            else if (fl.type === "radial") b = L(fl.cx + fl.r, fl.cy);
            else { const ang = ((fl.angle - 90) * Math.PI) / 180; const rr = 0.35; b = L(fl.cx + (Math.cos(ang) * rr * Math.min(lb.w, lb.h)) / (lb.w || 1), fl.cy + (Math.sin(ang) * rr * Math.min(lb.w, lb.h)) / (lb.h || 1)); }
            return (
              <g>
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--panel)" strokeWidth={3} />
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={selColor} strokeWidth={1} />
                <circle data-grad="a" cx={a.x} cy={a.y} r={6} fill={fl.stops[0]?.color} stroke="var(--panel)" strokeWidth={2} style={{ cursor: "move" }}><title>{fl.type === "linear" ? tt("Origen del degradado") : tt("Centro")}</title></circle>
                <rect data-grad="b" x={b.x - 6} y={b.y - 6} width={12} height={12} fill={fl.stops.at(-1)?.color} stroke="var(--panel)" strokeWidth={2} style={{ cursor: "move" }}><title>{fl.type === "linear" ? tt("Final del degradado") : fl.type === "radial" ? tt("Radio") : tt("Ángulo")}</title></rect>
              </g>
            );
          })()}

          {/* drafts */}
          {draft && (() => {
            const p = S(draft);
            const w = draft.w * z, h = draft.h * z;
            if (tool === "ellipse") return <ellipse cx={p.x + w / 2} cy={p.y + h / 2} rx={w / 2} ry={h / 2} fill="none" stroke={selColor} />;
            return <rect x={p.x} y={p.y} width={w} height={h} rx={tool === "rrect" ? toolParams.radius * z : 0} fill="none" stroke={selColor} strokeDasharray={tool === "artboard" ? "5 3" : undefined} />;
          })()}
          {lineDraft && <line x1={S(lineDraft[0]).x} y1={S(lineDraft[0]).y} x2={S(lineDraft[1]).x} y2={S(lineDraft[1]).y} stroke={selColor} />}
          {pencil.length > 1 && <polyline points={pencil.map((p) => `${S(p).x},${S(p).y}`).join(" ")} fill="none" stroke={selColor} strokeWidth={tool === "brush" ? Math.max(1, toolParams.brushSize * z) : tool === "eraser" ? toolParams.eraserSize : 1.5} strokeLinecap="round" strokeLinejoin="round" opacity={tool === "eraser" ? 0.35 : 0.8} strokeDasharray={tool === "knife" ? "4 3" : undefined} />}
          {pen.length > 0 && (() => {
            const sm = [z, 0, 0, z, view.panX, view.panY] as [number, number, number, number, number, number];
            const last = pen[pen.length - 1];
            const hv = hover;
            const preview = hv && !g.current ? `M${S(last).x} ${S(last).y}C${S({ x: last.x + last.hox, y: last.y + last.hoy }).x} ${S({ x: last.x + last.hox, y: last.y + last.hoy }).y} ${S(hv).x} ${S(hv).y} ${S(hv).x} ${S(hv).y}` : "";
            return (
              <g pointerEvents="none">
                <path d={subsToD([{ closed: false, pts: pen }])} transform={matStr(sm)} fill="none" stroke={selColor} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                {preview && <path d={preview} fill="none" stroke={selColor} strokeDasharray="4 3" />}
                {pen.map((p, i) => {
                  const a = S(p);
                  const ho = S({ x: p.x + p.hox, y: p.y + p.hoy });
                  const hi = S({ x: p.x + p.hix, y: p.y + p.hiy });
                  return (
                    <g key={i}>
                      {i === pen.length - 1 && (p.hox || p.hoy) ? (<><line x1={hi.x} y1={hi.y} x2={ho.x} y2={ho.y} stroke={selColor} /><circle cx={ho.x} cy={ho.y} r={3} fill={selColor} /><circle cx={hi.x} cy={hi.y} r={3} fill={selColor} /></>) : null}
                      <rect x={a.x - 4} y={a.y - 4} width={8} height={8} fill={i === 0 ? selColor : "var(--panel)"} stroke={selColor} />
                    </g>
                  );
                })}
              </g>
            );
          })()}
          {marquee && (() => {
            const p = S(marquee);
            return <rect x={p.x} y={p.y} width={marquee.w * z} height={marquee.h * z} fill="var(--selection-fill)" stroke={selColor} strokeDasharray="3 2" />;
          })()}
        </g>
        {ui.rulers && <Rulers zoom={z} panX={view.panX} panY={view.panY} selBounds={selBounds} t={ui.rulerT ?? 0} l={ui.rulerL ?? 0} />}
      </svg>
      {editingText && <TextEditor id={editingText} />}
      {activeLayer?.locked && (tool !== "select" && tool !== "direct" && tool !== "hand" && tool !== "zoom") && (
        <div className="vs-chip absolute bottom-3 left-1/2 -translate-x-1/2">{tt("La capa activa «")}{activeLayer.name}{tt("» está bloqueada")}</div>
      )}
    </div>
  );
}

function toggleSmooth(id: string, refs: { sub: number; idx: number }[]) {
  ed().commit("Convertir nodo", (d) => {
    const n = find(d as Doc, id)?.node;
    if (n?.type !== "path") return;
    for (const r of refs) {
      const s = n.subs[r.sub];
      const p = s?.pts[r.idx];
      if (!p) continue;
      if (p.smooth || p.hix || p.hiy || p.hox || p.hoy) {
        Object.assign(p, { hix: 0, hiy: 0, hox: 0, hoy: 0, smooth: false });
      } else {
        const prev = s.pts[(r.idx - 1 + s.pts.length) % s.pts.length];
        const next = s.pts[(r.idx + 1) % s.pts.length];
        const dx = (next.x - prev.x) / 6, dy = (next.y - prev.y) / 6;
        Object.assign(p, { hix: -dx, hiy: -dy, hox: dx, hoy: dy, smooth: true });
      }
    }
  });
}
export { toggleSmooth };

function norm(a: XY, b: XY): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}
function shapeRect(a: XY, b: XY, square: boolean, center: boolean): Rect {
  let dx = b.x - a.x, dy = b.y - a.y;
  if (square) {
    const s = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * s;
    dy = Math.sign(dy || 1) * s;
  }
  if (center) return { x: a.x - Math.abs(dx), y: a.y - Math.abs(dy), w: Math.abs(dx) * 2, h: Math.abs(dy) * 2 };
  return norm(a, { x: a.x + dx, y: a.y + dy });
}

/** Ajusta una guía a los bordes y al centro de las mesas (8 px de pantalla); si no, a unidades enteras. */
export function snapGuide(doc: Doc, axis: "x" | "y", v: number, zoom: number): number {
  const tol = 8 / zoom;
  let best = v, dist = tol;
  for (const a of doc.artboards) {
    const o = axis === "x" ? a.x : a.y, len = axis === "x" ? a.w : a.h;
    for (const c of [o, o + len / 2, o + len]) { const dd = Math.abs(c - v); if (dd < dist) { dist = dd; best = c; } }
  }
  if (best !== v) return Math.round(best * 100) / 100;
  return zoom >= 4 ? Math.round(v * 10) / 10 : Math.round(v);
}

function Rulers({ zoom, panX, panY, selBounds, t, l }: { zoom: number; panX: number; panY: number; selBounds: Rect | null; t: number; l: number }) {
  const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
  const step = steps.find((s) => s * zoom >= 50) ?? 5000;
  const ticks = (pan: number, len: number) => {
    const out: number[] = [];
    const start = Math.floor(-pan / zoom / step) * step;
    for (let v = start; v * zoom + pan < len; v += step) out.push(v);
    return out;
  };
  const W = typeof window !== "undefined" ? window.innerWidth : 2000;
  const H = typeof window !== "undefined" ? window.innerHeight : 2000;
  return (
    <g style={{ fontFamily: "var(--font-mono)" }} fontSize={9}>
      <clipPath id="vs-ruler-y"><rect x={0} y={t} width={20} height={100000} /></clipPath>
      <g data-ruler="y" style={{ cursor: "e-resize" }} transform={`translate(${l} 0)`} clipPath="url(#vs-ruler-y)">
        <rect x={0} y={t} width={20} height="100%" fill="var(--panel)" />
        {selBounds && <rect y={selBounds.y * zoom + panY} x={0} height={selBounds.h * zoom} width={20} fill="var(--selection-fill)" />}
        {ticks(panY, H).map((v) => (
          <g key={v} transform={`translate(0 ${v * zoom + panY})`}>
            <line x1={8} x2={20} stroke="var(--muted-foreground)" />
            <text x={10} y={3} fill="var(--muted-foreground)" transform="rotate(-90 10 3)" textAnchor="end">{v}</text>
            {[1, 2, 3, 4].map((k) => <line key={k} y1={(k * step * zoom) / 5} y2={(k * step * zoom) / 5} x1={15} x2={20} stroke="var(--border-strong)" />)}
          </g>
        ))}
        <line y1={t} y2="100%" x1={20} x2={20} stroke="var(--border)" />
      </g>
      <g data-ruler="x" style={{ cursor: "s-resize" }} transform={`translate(0 ${t})`}>
        <rect x={0} y={0} width="100%" height={20} fill="var(--panel)" />
        {selBounds && <rect x={selBounds.x * zoom + panX} y={0} width={selBounds.w * zoom} height={20} fill="var(--selection-fill)" />}
        {ticks(panX, W).map((v) => (
          <g key={v} transform={`translate(${v * zoom + panX} 0)`}>
            <line y1={8} y2={20} stroke="var(--muted-foreground)" />
            <text x={3} y={10} fill="var(--muted-foreground)">{v}</text>
            {[1, 2, 3, 4].map((k) => <line key={k} x1={(k * step * zoom) / 5} x2={(k * step * zoom) / 5} y1={15} y2={20} stroke="var(--border-strong)" />)}
          </g>
        ))}
        <line x1={0} x2="100%" y1={20} y2={20} stroke="var(--border)" />
      </g>
      <rect x={l} y={t} width={20} height={20} fill="var(--panel)" />
    </g>
  );
}

function TextEditor({ id }: { id: string }) {
  const doc = useEd((s) => s.doc);
  const view = useEd((s) => s.view);
  const ref = useRef<HTMLTextAreaElement>(null);
  const f = find(doc, id);
  useEffect(() => {
    ed().beginGesture();
    // El clic que crea el texto termina después de montar el cuadro y le quitaría el foco:
    // se enfoca en el siguiente fotograma para que se pueda escribir enseguida.
    const focus = () => { const el = ref.current; if (el && document.activeElement !== el) { el.focus(); el.select(); } };
    focus();
    const raf = requestAnimationFrame(focus);
    const t = setTimeout(focus, 60);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
      ed().endGesture("Editar texto");
    };
  }, [id]);
  if (!f || f.node.type !== "text") return null;
  const n = f.node;
  const W = mul(f.parentM, n.m);
  const s = Math.hypot(W[0], W[1]) * view.zoom;
  const b = worldBounds(doc, id)!;
  const fs = n.style.fill;
  return (
    <>
    {/* Oculta el texto del lienzo mientras se edita para que no se vea dos veces. */}
    <style>{`[data-node-id="${id}"]{visibility:hidden}`}</style>
    <textarea
      ref={ref}
      aria-label={tt("Editar texto")}
      className="vs-text-editor absolute"
      value={n.text}
      spellCheck={false}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) {
          e.preventDefault();
          useEd.setState({ editingText: null });
        }
        e.stopPropagation();
      }}
      onChange={(e) => {
        const v = e.target.value;
        ed().updateGesture((d) => {
          const nn = find(d as Doc, id)?.node;
          if (nn?.type === "text") nn.text = v;
        });
      }}
      style={{
        left: b.x * view.zoom + view.panX - 4,
        top: b.y * view.zoom + view.panY - 2,
        minWidth: n.box ? undefined : Math.max(60, b.w * view.zoom + 24),
        width: n.box ? n.box * s + 8 : undefined,
        whiteSpace: n.box ? "pre-wrap" : undefined,
        height: b.h * view.zoom + 8,
        fontFamily: n.font,
        fontSize: n.size * s,
        fontWeight: n.weight,
        fontStyle: n.italic ? "italic" : "normal",
        lineHeight: `${n.size * n.lineHeight * s}px`,
        letterSpacing: (n.tracking / 1000) * n.size * s,
        textAlign: n.align,
        color: fs.type === "solid" ? fs.color : "#1b1b1b",
        paddingTop: Math.max(0, n.size * s * (0.8 - 0.5 * n.lineHeight) - 0) + 2,
      }}
    />
    </>
  );
}

/** Puntos del perfil de anchura de los trazados seleccionados (herramienta Anchura). */
function WidthMarks({ doc, ids, S }: { doc: Doc; ids: string[]; S: (p: XY) => XY }) {
  const out: React.ReactNode[] = [];
  for (const id of ids) {
    const n = find(doc, id)?.node;
    if (n?.type !== "path" || !n.widths?.length) continue;
    const W = worldM(doc, id);
    const ws = [...n.widths].sort((a, b) => a.t - b.t);
    for (const sm of sampleSubs(n.subs, 2)) {
      if (sm.length < 2) continue;
      ws.forEach((q, i) => {
        const c = sm.reduce((a, b) => (Math.abs(b.t - q.t) < Math.abs(a.t - q.t) ? b : a));
        const r = (n.style.strokeWidth / 2) * q.w;
        const [p0, p1, p2] = [c, { x: c.x + c.nx * r, y: c.y + c.ny * r }, { x: c.x - c.nx * r, y: c.y - c.ny * r }].map((p) => S(ap(W, p.x, p.y)));
        out.push(
          <g key={`${id}-${c.sub}-${i}`} pointerEvents="none">
            <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="var(--selection)" strokeWidth={1} />
            <circle cx={p0.x} cy={p0.y} r={3} fill="#fff" stroke="var(--selection)" />
            <circle cx={p1.x} cy={p1.y} r={2.5} fill="var(--selection)" />
            <circle cx={p2.x} cy={p2.y} r={2.5} fill="var(--selection)" />
          </g>,
        );
      });
    }
  }
  return <g>{out}</g>;
}

/** Distancias entre la caja A (selección) y B (objeto o mesa): huecos o márgenes en horizontal y vertical. */
function Measures({ A, B, S }: { A: Rect; B: Rect; S: (p: XY) => XY }) {
  const segs: { a: XY; b: XY; d: number }[] = [];
  const midY = (Math.max(A.y, B.y) + Math.min(A.y + A.h, B.y + B.h)) / 2;
  const midX = (Math.max(A.x, B.x) + Math.min(A.x + A.w, B.x + B.w)) / 2;
  const yH = Math.max(A.y, B.y) < Math.min(A.y + A.h, B.y + B.h) ? midY : A.y + A.h / 2;
  const xV = Math.max(A.x, B.x) < Math.min(A.x + A.w, B.x + B.w) ? midX : A.x + A.w / 2;
  const inside = B.x <= A.x && B.y <= A.y && B.x + B.w >= A.x + A.w && B.y + B.h >= A.y + A.h;
  if (inside) {
    segs.push({ a: { x: B.x, y: yH }, b: { x: A.x, y: yH }, d: A.x - B.x });
    segs.push({ a: { x: A.x + A.w, y: yH }, b: { x: B.x + B.w, y: yH }, d: B.x + B.w - A.x - A.w });
    segs.push({ a: { x: xV, y: B.y }, b: { x: xV, y: A.y }, d: A.y - B.y });
    segs.push({ a: { x: xV, y: A.y + A.h }, b: { x: xV, y: B.y + B.h }, d: B.y + B.h - A.y - A.h });
  } else {
    if (B.x >= A.x + A.w) segs.push({ a: { x: A.x + A.w, y: yH }, b: { x: B.x, y: yH }, d: B.x - A.x - A.w });
    else if (A.x >= B.x + B.w) segs.push({ a: { x: B.x + B.w, y: yH }, b: { x: A.x, y: yH }, d: A.x - B.x - B.w });
    if (B.y >= A.y + A.h) segs.push({ a: { x: xV, y: A.y + A.h }, b: { x: xV, y: B.y }, d: B.y - A.y - A.h });
    else if (A.y >= B.y + B.h) segs.push({ a: { x: xV, y: B.y + B.h }, b: { x: xV, y: A.y }, d: A.y - B.y - B.h });
  }
  const c = "#e5484d";
  const bp = S({ x: B.x, y: B.y }), bq = S({ x: B.x + B.w, y: B.y + B.h });
  return (
    <g pointerEvents="none" data-measures>
      <rect x={bp.x} y={bp.y} width={bq.x - bp.x} height={bq.y - bp.y} fill="none" stroke={c} strokeDasharray="3 2" />
      {segs.filter((q) => q.d > 0.01).map((q, i) => {
        const a = S(q.a), b = S(q.b);
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const label = `${Math.round(q.d * 10) / 10}`;
        return (
          <g key={i}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={c} />
            <rect x={mx - label.length * 3.5 - 4} y={my - 8} width={label.length * 7 + 8} height={16} rx={3} fill={c} />
            <text x={mx} y={my + 4} textAnchor="middle" fontSize={11} fill="#fff" style={{ fontFamily: "var(--font-ui)" }}>{label}</text>
          </g>
        );
      })}
    </g>
  );
}
