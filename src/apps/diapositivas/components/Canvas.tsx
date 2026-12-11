/**
 * Lienzo de edición: seleccionar, mover, redimensionar y girar elementos, con guías magnéticas,
 * selección por recuadro y edición de texto en el sitio.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { DEFAULT_FRAME, GRID, expandGroups, plain, type El, type Frame, type ShapeEl, type Slide, type Theme } from "../lib/model";
import { tt } from "@/suite/i18n";
import { fitPoints, hit, simplify, union, type Box } from "../lib/geom";
import { ElBody, FooterLayer, MasterLayer, elStyle, slideBg, textCss, type FooterInfo } from "./SlideView";
import { clean } from "../lib/sanitize";

type Handle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
type Guide = { v?: number; h?: number };
type Drag =
  | { kind: "move"; start: [number, number]; orig: El[]; moved: boolean; dup?: boolean; child?: string }
  | { kind: "resize"; h: Handle; start: [number, number]; orig: El[]; box: Box }
  | { kind: "rotate"; orig: El; c: [number, number] }
  | { kind: "marquee"; start: [number, number]; cur: [number, number]; base: string[] }
  | { kind: "line"; end: 0 | 1; orig: El }
  | { kind: "draw"; pts: [number, number][] }
  | { kind: "pt"; i: number; orig: ShapeEl; abs: { x: number; y: number }[] };

export interface CanvasProps {
  slide: Slide;
  theme: Theme;
  scale: number;
  sel: string[];
  editing: string | null;
  others?: { name: string; color: string; ids: string[] }[];
  onSelect: (ids: string[]) => void;
  onEdit: (f: (els: El[]) => El[], history: boolean) => void;
  onStartEdit: (id: string) => void;
  onEndEdit: () => void;
  onContext: (e: React.MouseEvent, id: string | null) => void;
  editorRef: React.MutableRefObject<HTMLDivElement | null>;
  grid?: boolean;
  snapGrid?: boolean;
  painting?: boolean;
  footer?: FooterInfo;
  frame?: Frame;
  /** Herramienta de forma libre: el trazo terminado se entrega en unidades de diseño. */
  drawing?: boolean;
  onDrawn?: (pts: { x: number; y: number }[]) => void;
}

const HINT: Record<string, string> = { title: tt("Haz clic para añadir un título"), subtitle: tt("Haz clic para añadir un subtítulo"), body: tt("Haz clic para añadir texto"), number: "00" };
/** En el lienzo, los textos vacíos muestran una indicación (no sale al presentar ni al exportar). */
function placeholder(el: El): El {
  if (el.kind !== "text" || plain(el.html)) return el;
  const hint = el.prompt || (HINT[el.role ?? ""] ?? tt("Escribe aquí"));
  const html = /<(ul|ol)/.test(el.html) ? `<ul><li>${hint}</li></ul>` : `<p>${hint}</p>`;
  return { ...el, html, opacity: (el.opacity ?? 1) * 0.42 };
}

const rotPt = (x: number, y: number, deg: number): [number, number] => { const a = (deg * Math.PI) / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };

export function Canvas({ slide, theme, scale, sel, editing, others, onSelect, onEdit, onStartEdit, onEndEdit, onContext, editorRef, grid, snapGrid, painting, footer, frame = DEFAULT_FRAME, drawing, onDrawn }: CanvasProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const selected = slide.els.filter((e) => sel.includes(e.id));
  const bbox = selected.length ? union(selected.map((e) => ({ x: e.x, y: e.y, w: e.w, h: e.h }))) : null;

  const pt = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = stageRef.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale];
  };
  const set = (d: Drag | null) => { dragRef.current = d; setDrag(d); };

  const begin = (e: React.PointerEvent, d: Drag) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    set(d);
  };

  /** Ajuste magnético de una caja que se mueve: devuelve el desplazamiento corregido y las guías. */
  const snap = (b: Box, ignore: Set<string>): { dx: number; dy: number; g: Guide[] } => {
    const th = 7 / scale;
    const xs = [0, frame.w / 2, frame.w], ys = [0, frame.h / 2, frame.h];
    for (const o of slide.els) if (!ignore.has(o.id)) { xs.push(o.x, o.x + o.w / 2, o.x + o.w); ys.push(o.y, o.y + o.h / 2, o.y + o.h); }
    let best: { d: number; v: number } | null = null, bestY: { d: number; v: number } | null = null;
    for (const cand of [b.x, b.x + b.w / 2, b.x + b.w]) for (const x of xs) { const d = x - cand; if (Math.abs(d) < th && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, v: x }; }
    for (const cand of [b.y, b.y + b.h / 2, b.y + b.h]) for (const y of ys) { const d = y - cand; if (Math.abs(d) < th && (!bestY || Math.abs(d) < Math.abs(bestY.d))) bestY = { d, v: y }; }
    const g: Guide[] = [];
    if (best) g.push({ v: best.v });
    if (bestY) g.push({ h: bestY.v });
    return { dx: best?.d ?? 0, dy: bestY?.d ?? 0, g };
  };

  useEffect(() => {
    if (!drag) return;
    const move = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const [x, y] = pt(ev);
      if (d.kind === "draw") {
        const last = d.pts[d.pts.length - 1];
        if (Math.hypot(x - last[0], y - last[1]) * scale < 2) return;
        set({ ...d, pts: [...d.pts, [x, y]] });
        return;
      }
      if (d.kind === "pt") {
        const o = d.orig, cx = o.x + o.w / 2, cy = o.y + o.h / 2;
        const [lx, ly] = rotPt(x - cx, y - cy, -(o.rot ?? 0));
        const abs = d.abs.map((p, i) => (i === d.i ? { x: cx + lx, y: cy + ly } : p));
        const { box, pts } = fitPoints(abs);
        const first = !("moved" in d);
        dragRef.current = { ...d, moved: true } as Drag;
        onEdit((els) => els.map((el) => (el.id === o.id ? { ...el, x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h), pts } as El : el)), first);
        return;
      }
      if (d.kind === "marquee") {
        const nd = { ...d, cur: [x, y] as [number, number] };
        set(nd);
        const r = { x: Math.min(d.start[0], x), y: Math.min(d.start[1], y), w: Math.abs(x - d.start[0]), h: Math.abs(y - d.start[1]) };
        const ids = slide.els.filter((el) => !el.locked && hit(r, el)).map((el) => el.id);
        onSelect(expandGroups([...new Set([...d.base, ...ids])], slide.els));
        return;
      }
      if (d.kind === "move") {
        let dx = x - d.start[0], dy = y - d.start[1];
        if (!d.moved && Math.hypot(dx, dy) * scale < 3) return;
        if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        const b = union(d.orig.map((o) => ({ x: o.x + dx, y: o.y + dy, w: o.w, h: o.h })));
        const s = ev.altKey || ev.metaKey ? { dx: 0, dy: 0, g: [] as Guide[] }
          : snapGrid ? { dx: Math.round(b.x / GRID) * GRID - b.x, dy: Math.round(b.y / GRID) * GRID - b.y, g: [] as Guide[] }
          : snap(b, new Set(d.orig.map((o) => o.id)));
        dx += s.dx; dy += s.dy;
        setGuides(s.g);
        const first = !d.moved;
        dragRef.current = { ...d, moved: true };
        const map = new Map(d.orig.map((o) => [o.id, o]));
        onEdit((els) => els.map((el) => { const o = map.get(el.id); return o ? { ...el, x: Math.round(o.x + dx), y: Math.round(o.y + dy) } : el; }), first);
        return;
      }
      if (d.kind === "rotate") {
        let a = (Math.atan2(y - d.c[1], x - d.c[0]) * 180) / Math.PI + 90;
        a = ((a % 360) + 360) % 360;
        if (ev.shiftKey) a = Math.round(a / 15) * 15;
        else for (const s of [0, 90, 180, 270, 360]) if (Math.abs(a - s) < 3) a = s % 360;
        const first = !("moved" in d);
        dragRef.current = { ...d, moved: true } as Drag;
        onEdit((els) => els.map((el) => (el.id === d.orig.id ? { ...el, rot: Math.round(a) || undefined } : el)), first);
        return;
      }
      if (d.kind === "line") {
        const o = d.orig;
        const ends: [number, number][] = o.kind === "line" && o.flip ? [[o.x, o.y + o.h], [o.x + o.w, o.y]] : [[o.x, o.y], [o.x + o.w, o.y + o.h]];
        ends[d.end] = [Math.round(x), Math.round(y)];
        if (ev.shiftKey) { const [a, b] = [ends[1 - d.end], ends[d.end]]; if (Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1])) b[1] = a[1]; else b[0] = a[0]; }
        const [p, q] = ends;
        const nx = Math.min(p[0], q[0]), ny = Math.min(p[1], q[1]);
        const flip = (q[0] - p[0]) * (q[1] - p[1]) < 0;
        const first = !("moved" in d);
        dragRef.current = { ...d, moved: true } as Drag;
        onEdit((els) => els.map((el) => (el.id === o.id ? { ...el, x: nx, y: ny, w: Math.abs(q[0] - p[0]), h: Math.abs(q[1] - p[1]), flip } as El : el)), first);
        return;
      }
      if (d.kind === "resize") {
        const first = !("moved" in d);
        dragRef.current = { ...d, moved: true } as Drag;
        const dx0 = x - d.start[0], dy0 = y - d.start[1];
        const keep = ev.shiftKey || (d.orig.length === 1 && d.orig[0].kind === "image" && d.h.length === 2);
        if (d.orig.length === 1) {
          const o = d.orig[0];
          const [lx, ly] = rotPt(dx0, dy0, -(o.rot ?? 0));
          let w = o.w, h = o.h, cxl = 0, cyl = 0;
          if (d.h.includes("e")) { w = o.w + lx; } if (d.h.includes("w")) { w = o.w - lx; }
          if (d.h.includes("s")) { h = o.h + ly; } if (d.h.includes("n")) { h = o.h - ly; }
          if (keep && d.h.length === 2) { const k = Math.max(w / o.w, h / o.h); w = o.w * k; h = o.h * k; }
          w = Math.max(12, w); h = Math.max(12, h);
          if (d.h.includes("e")) cxl = (w - o.w) / 2; if (d.h.includes("w")) cxl = -(w - o.w) / 2;
          if (d.h.includes("s")) cyl = (h - o.h) / 2; if (d.h.includes("n")) cyl = -(h - o.h) / 2;
          const [wx, wy] = rotPt(cxl, cyl, o.rot ?? 0);
          const cx = o.x + o.w / 2 + wx, cy = o.y + o.h / 2 + wy;
          onEdit((els) => els.map((el) => (el.id === o.id ? { ...el, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w: Math.round(w), h: Math.round(h) } : el)), first);
        } else {
          const b = d.box;
          let nx = b.x, ny = b.y, nw = b.w, nh = b.h;
          if (d.h.includes("e")) nw = b.w + dx0; if (d.h.includes("w")) { nw = b.w - dx0; nx = b.x + dx0; }
          if (d.h.includes("s")) nh = b.h + dy0; if (d.h.includes("n")) { nh = b.h - dy0; ny = b.y + dy0; }
          nw = Math.max(20, nw); nh = Math.max(20, nh);
          if (keep) { const k = Math.max(nw / b.w, nh / b.h); if (d.h.includes("w")) nx = b.x + b.w - b.w * k; if (d.h.includes("n")) ny = b.y + b.h - b.h * k; nw = b.w * k; nh = b.h * k; }
          const kx = nw / b.w, ky = nh / b.h;
          const map = new Map(d.orig.map((o) => [o.id, o]));
          onEdit((els) => els.map((el) => { const o = map.get(el.id); return o ? { ...el, x: Math.round(nx + (o.x - b.x) * kx), y: Math.round(ny + (o.y - b.y) * ky), w: Math.round(o.w * kx), h: Math.round(o.h * ky) } : el; }), first);
        }
      }
    };
    const up = () => {
      const d = dragRef.current;
      if (d?.kind === "draw" && d.pts.length > 2) onDrawn?.(simplify(d.pts.map(([x, y]) => ({ x, y })), 7));
      if (d?.kind === "move" && !d.moved && d.child) onSelect([d.child]);
      set(null); setGuides([]);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  }, [drag?.kind, slide, scale]); // eslint-disable-line react-hooks/exhaustive-deps

  const downEl = (e: React.PointerEvent, el: El) => {
    if (e.button === 2) { if (!sel.includes(el.id)) onSelect([el.id]); return; }
    if (editing === el.id) return;
    if (editing) onEndEdit();
    if (el.locked) { onSelect([el.id]); startMarquee(e, true); return; }
    let ids = sel;
    const members = expandGroups([el.id], slide.els);
    // Con el grupo ya seleccionado, un clic sin arrastrar selecciona solo ese miembro
    const child = el.group && members.length > 1 && members.every((m) => sel.includes(m)) && sel.length === members.length ? el.id : undefined;
    if (e.shiftKey || e.metaKey || e.ctrlKey) ids = sel.includes(el.id) ? sel.filter((i) => !members.includes(i)) : [...new Set([...sel, ...members])];
    else if (!sel.includes(el.id)) ids = members;
    onSelect(ids);
    const orig = slide.els.filter((x) => ids.includes(x.id) && !x.locked);
    if (orig.length) begin(e, { kind: "move", start: pt(e), orig, moved: false, child });
  };
  const startMarquee = (e: React.PointerEvent, keepSel = false) => {
    if (editing) onEndEdit();
    const p = pt(e);
    const base = e.shiftKey ? sel : [];
    if (!keepSel) onSelect(base);
    begin(e, { kind: "marquee", start: p, cur: p, base });
  };

  const single = selected.length === 1 ? selected[0] : null;
  const marquee = drag?.kind === "marquee" ? { x: Math.min(drag.start[0], drag.cur[0]), y: Math.min(drag.start[1], drag.cur[1]), w: Math.abs(drag.cur[0] - drag.start[0]), h: Math.abs(drag.cur[1] - drag.start[1]) } : null;
  const inv = 1 / scale;

  return (
    <div className={`cl-stage-box cl-canvas${painting ? " is-painting" : ""}${drawing ? " is-drawing" : ""}`} style={{ width: frame.w * scale, height: frame.h * scale }} onContextMenu={(e) => { e.preventDefault(); const t = (e.target as HTMLElement).closest("[data-el]"); onContext(e, t ? t.getAttribute("data-el") : null); }}>
      <div ref={stageRef} className="cl-stage" style={{ width: frame.w, height: frame.h, transform: `scale(${scale})`, background: slideBg(slide, theme, frame) }} onPointerDown={(e) => { if (e.button !== 0) return; if (drawing) { e.stopPropagation(); (e.target as Element).setPointerCapture?.(e.pointerId); set({ kind: "draw", pts: [pt(e)] }); return; } startMarquee(e); }}>
        <MasterLayer slide={slide} theme={theme} frame={frame} />
        {slide.els.map((el) => (
          <div key={el.id} data-el={el.id} className={`cl-el is-${el.kind}${el.locked ? " is-locked" : ""}${editing === el.id ? " is-editing" : ""}`} style={elStyle(el)}
            onPointerDown={(e) => { if (drawing) return; downEl(e, el); }}
            onDoubleClick={(e) => { e.stopPropagation(); if (el.kind === "text" || el.kind === "shape") onStartEdit(el.id); }}>
            {editing === el.id && (el.kind === "text" || el.kind === "shape")
              ? <>
                  {el.kind === "shape" && <ElBody el={el} theme={theme} hideText />}
                  <TextEditor el={el} theme={theme} editorRef={editorRef} onEdit={onEdit} />
                </>
              : <ElBody el={placeholder(el)} theme={theme} />}
          </div>
        ))}

        <FooterLayer fi={footer} slide={slide} theme={theme} />
        {grid && <div className="cl-grid" style={{ backgroundSize: `${GRID}px ${GRID}px`, "--cl-gw": `${Math.max(1, inv)}px` } as React.CSSProperties} />}

        {/* Selección de otras personas */}
        {others?.flatMap((o) => slide.els.filter((el) => o.ids.includes(el.id)).map((el) => (
          <div key={`${o.name}-${el.id}`} className="cl-other" style={{ ...elStyle(el), opacity: 1, borderColor: o.color, borderWidth: 3 * inv }}>
            <span style={{ background: o.color, transform: `scale(${inv})` }}>{o.name}</span>
          </div>
        )))}

        {/* Marco de selección */}
        {selected.map((el) => (
          <div key={`s-${el.id}`} className="cl-sel" style={{ ...elStyle(el), opacity: 1, borderWidth: 1.5 * inv }} />
        ))}
        {/* Trayectorias de los elementos seleccionados */}
        {selected.some((el) => el.fx?.some((f) => f.cls === "path")) && (
          <svg className="cl-paths" width={frame.w} height={frame.h} aria-hidden>
            {selected.flatMap((el) => {
              let cx = el.x + el.w / 2, cy = el.y + el.h / 2;
              return [...(el.fx ?? [])].filter((f) => f.cls === "path").sort((a, b) => a.order - b.order).map((f) => {
                const x2 = cx + (f.dx ?? 0), y2 = cy + (f.dy ?? 0);
                const g = (
                  <g key={`${el.id}-${f.id}`}>
                    <rect x={x2 - el.w / 2} y={y2 - el.h / 2} width={el.w} height={el.h} fill="none" stroke="#2F5DA8" strokeDasharray={`${8 * inv} ${6 * inv}`} strokeWidth={1.5 * inv} opacity={0.6} />
                    <line x1={cx} y1={cy} x2={x2} y2={y2} stroke="#2F5DA8" strokeWidth={2.5 * inv} strokeDasharray={`${10 * inv} ${7 * inv}`} />
                    <circle cx={cx} cy={cy} r={7 * inv} fill="#6E8A52" /><circle cx={x2} cy={y2} r={7 * inv} fill="#C6413A" />
                  </g>
                );
                cx = x2; cy = y2;
                return g;
              });
            })}
          </svg>
        )}
        {bbox && selected.length > 1 && <div className="cl-sel is-group" style={{ left: bbox.x, top: bbox.y, width: bbox.w, height: bbox.h, borderWidth: 1.5 * inv }} />}

        {!editing && single?.kind === "line" && !single.locked && ([0, 1] as const).map((end) => {
          const pts = single.flip ? [[single.x, single.y + single.h], [single.x + single.w, single.y]] : [[single.x, single.y], [single.x + single.w, single.y + single.h]];
          return <div key={end} className="cl-handle" style={{ left: pts[end][0], top: pts[end][1], width: 14 * inv, height: 14 * inv, borderWidth: 2 * inv }} onPointerDown={(e) => begin(e, { kind: "line", end, orig: single })} />;
        })}

        {!editing && bbox && single?.kind !== "line" && !(single?.locked) && (() => {
          const box = single ?? { ...bbox, rot: 0 };
          return (
            <div className="cl-handles" style={{ left: box.x, top: box.y, width: box.w, height: box.h, transform: box.rot ? `rotate(${box.rot}deg)` : undefined }}>
              {HANDLES.map((h) => (
                <div key={h} className={`cl-handle is-${h}`} style={{ width: 14 * inv, height: 14 * inv, borderWidth: 2 * inv, margin: -7 * inv }}
                  onPointerDown={(e) => begin(e, { kind: "resize", h, start: pt(e), orig: selected.filter((x) => !x.locked), box: bbox })} />
              ))}
              {single && <>
                <div className="cl-rot-stem" style={{ width: 1.5 * inv, height: 34 * inv, top: -34 * inv }} />
                <div className="cl-handle is-rot" title="" style={{ width: 16 * inv, height: 16 * inv, borderWidth: 2 * inv, top: -42 * inv, marginLeft: -8 * inv }}
                  onPointerDown={(e) => begin(e, { kind: "rotate", orig: single, c: [single.x + single.w / 2, single.y + single.h / 2] })} />
              </>}
            </div>
          );
        })()}

        {guides.map((g, i) => (g.v !== undefined
          ? <div key={i} className="cl-guide is-v" style={{ left: g.v, width: 1.5 * inv }} />
          : <div key={i} className="cl-guide is-h" style={{ top: g.h, height: 1.5 * inv }} />))}
        {/* Puntos de una forma libre */}
        {!editing && single?.kind === "shape" && single.pts && !single.locked && (() => {
          const o = single, n = o.pts!.length, closed = o.closed !== false;
          const abs = o.pts!.map((p) => ({ x: o.x + p.x * o.w, y: o.y + p.y * o.h }));
          const local = (p: { x: number; y: number }) => ({ left: p.x - o.x, top: p.y - o.y });
          return (
            <div className="cl-handles cl-pts" style={{ left: o.x, top: o.y, width: o.w, height: o.h, transform: o.rot ? `rotate(${o.rot}deg)` : undefined }}>
              {abs.map((p, i) => {
                const q = abs[(i + 1) % n];
                if (!closed && i === n - 1) return null;
                return <div key={`m${i}`} className="cl-pt is-mid" title={tt("Añadir un punto")} style={{ ...local({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }), width: 10 * inv, height: 10 * inv, margin: -5 * inv, borderWidth: 1.5 * inv }}
                  onPointerDown={(e) => { const a = [...abs.slice(0, i + 1), { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, ...abs.slice(i + 1)]; begin(e, { kind: "pt", i: i + 1, orig: o, abs: a }); }} />;
              })}
              {abs.map((p, i) => <div key={i} className="cl-pt" title={tt("Doble clic para eliminar el punto")} style={{ ...local(p), width: 13 * inv, height: 13 * inv, margin: -6.5 * inv, borderWidth: 2 * inv }}
                onPointerDown={(e) => begin(e, { kind: "pt", i, orig: o, abs })}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (n <= (closed ? 3 : 2)) return;
                  const { box, pts } = fitPoints(abs.filter((_, j) => j !== i));
                  onEdit((els) => els.map((el) => (el.id === o.id ? { ...el, x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h), pts } as El : el)), true);
                }} />)}
            </div>
          );
        })()}
        {drag?.kind === "draw" && <svg className="cl-paths" width={frame.w} height={frame.h} aria-hidden><polyline points={drag.pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="#2F5DA8" strokeWidth={3 * inv} strokeLinecap="round" strokeLinejoin="round" /></svg>}
        {marquee && <div className="cl-marquee" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h, borderWidth: 1.5 * inv }} />}
      </div>
    </div>
  );
}

/** Texto editable en el sitio. No es controlado: el HTML se pone una vez y se lee al escribir. */
function TextEditor({ el, theme, editorRef, onEdit }: { el: El; theme: Theme; editorRef: React.MutableRefObject<HTMLDivElement | null>; onEdit: CanvasProps["onEdit"] }) {
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const html = "html" in el ? el.html ?? "" : "";
  useLayoutEffect(() => {
    const d = ref.current!;
    d.innerHTML = clean(html) || "<p><br></p>";
    // El cursor va dentro del último párrafo o viñeta (aunque esté vacío)
    const blocks = d.querySelectorAll("p, li");
    const last = blocks[blocks.length - 1] as HTMLElement | undefined;
    if (last && !last.textContent) last.innerHTML = "<br>";
    editorRef.current = d;
    d.focus();
    const r = document.createRange(); r.selectNodeContents(last ?? d); r.collapse(!last?.textContent ? true : false);
    const s = window.getSelection(); s?.removeAllRanges(); s?.addRange(r);
    return () => { if (editorRef.current === d) editorRef.current = null; };
  }, [el.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = el.kind === "shape" ? textCss({ align: "center", valign: "middle", color: "@altInk", ...el.style }, theme, 24) : el.kind === "text" ? textCss(el.style, theme, el.pad ?? 0) : {};
  return (
    <div className="cl-text is-edit" style={style} onPointerDown={(e) => e.stopPropagation()}>
      <div
        ref={ref}
        className="cl-rich"
        contentEditable
        suppressContentEditableWarning
        spellCheck
        lang={document.documentElement.lang || "es"}
        onInput={() => {
          const d = ref.current!;
          const next = d.innerHTML;
          const grow = el.kind === "text" ? d.offsetHeight + (el.pad ?? 0) * 2 : 0;
          onEdit((els) => els.map((x) => (x.id === el.id ? { ...x, html: next, ...(grow > x.h + 1 ? { h: Math.ceil(grow) } : {}) } as El : x)), first.current);
          first.current = false;
        }}
      />
    </div>
  );
}
