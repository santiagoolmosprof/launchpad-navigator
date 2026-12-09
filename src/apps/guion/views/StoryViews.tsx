import { useMemo, useRef, useState } from "react";
import { ArrowUpRight, FilePlus2, GripVertical, Plus, Trash2 } from "lucide-react";
import { patchBlock, updateDoc, useDoc, useScenes } from "../lib/store";
import type { Beat, Plotline, Scene } from "../lib/types";
import { BEAT_PARTS, BEAT_TEMPLATES, BEAT_W, PART_W, beatToScene, newPlotline, templateBeats, timelineColumns, toggleThread } from "../lib/beats";
import { CARD_COLORS, uid } from "../lib/utils";
import { colorOf, ViewHead } from "../ui";

import { tt } from "@/suite/i18n";
const sceneLabel = (s: Scene) => `${s.number}. ${s.heading.text || "(sin encabezado)"}`;

/* ---------- Beat board ---------- */

/**
 * Beat board: tarjetas libres sobre un lienzo dividido en las partes de la historia. Sirve para
 * pensar la estructura antes de escribir. Cada tarjeta puede ligarse a una escena o convertirse en una.
 */
export function BeatBoardView({ onOpenScene }: { onOpenScene: (id: string) => void }) {
  const doc = useDoc();
  const scenes = useScenes();
  const beats = doc.beats ?? [];
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number; x: number; y: number } | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const height = Math.max(900, ...beats.map((b) => b.y + 220));

  const setBeats = (fn: (b: Beat[]) => Beat[]) => updateDoc((d) => ({ ...d, beats: fn(d.beats ?? []) }));
  const patch = (id: string, p: Partial<Beat>) => setBeats((bs) => bs.map((b) => (b.id === id ? { ...b, ...p } : b)));
  const add = (x: number, y: number) => setBeats((bs) => [...bs, { id: uid("beat"), title: tt("Nuevo beat"), text: "", color: "slate", x: Math.max(0, x - BEAT_W / 2), y: Math.max(40, y - 20) }]);
  const point = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toScene = (b: Beat) => {
    const acts = Array.from(new Set(scenes.map((s) => s.act)));
    const blocks = beatToScene(b, acts.length ? acts : ["ACTO I", "ACTO II", "ACTO III"]);
    updateDoc((d) => ({ ...d, blocks: [...d.blocks, ...blocks], beats: (d.beats ?? []).map((x) => (x.id === b.id ? { ...x, sceneId: blocks[0]!.id } : x)) }));
  };

  return (
    <div className="gs-view"><div className="gs-view-inner" style={{ maxWidth: "none" }}>
      <ViewHead title={tt("Beat board")} description={tt("Tarjetas libres para pensar la historia: muévelas por el lienzo, doble clic en un hueco para crear una. Cada tarjeta puede ligarse a una escena o convertirse en una nueva.")}>
        <select className="st-select" aria-label={tt("Añadir plantilla")} value="" onChange={(e) => { const id = e.target.value; if (id) setBeats((bs) => [...bs, ...templateBeats(id, bs)]); }}>
          <option value="">{tt("Añadir plantilla…")}</option>
          {BEAT_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <button type="button" className="st-action is-primary" onClick={() => add(PART_W / 2, 60 + (beats.length ? Math.max(...beats.map((b) => b.y)) + 150 : 0))}><Plus size={14} /> {tt("Nuevo beat")}</button>
      </ViewHead>
      <div className="gs-beats-scroll">
        <div
          ref={canvas}
          className="gs-beats"
          style={{ width: PART_W * BEAT_PARTS.length, height }}
          onDoubleClick={(e) => { if (e.target === canvas.current || (e.target as HTMLElement).classList.contains("gs-beat-part")) { const p = point(e); add(p.x, p.y); } }}
          onPointerMove={(e) => { if (!drag) return; const p = point(e); setDrag({ ...drag, x: Math.max(0, p.x - drag.dx), y: Math.max(32, p.y - drag.dy) }); }}
          onPointerUp={() => { if (drag) { patch(drag.id, { x: Math.round(drag.x), y: Math.round(drag.y) }); setDrag(null); } }}
        >
          {BEAT_PARTS.map((p, i) => <div key={p} className="gs-beat-part" style={{ left: i * PART_W, width: PART_W }}><span>{p}</span></div>)}
          {beats.map((b) => {
            const at = drag?.id === b.id ? drag : b;
            const scene = b.sceneId ? scenes.find((s) => s.id === b.sceneId) : undefined;
            return (
              <article key={b.id} className={`gs-beat ${drag?.id === b.id ? "is-dragging" : ""}`} style={{ left: at.x, top: at.y, width: BEAT_W, "--card-color": colorOf(b.color) } as React.CSSProperties}>
                <header
                  onPointerDown={(e) => {
                    // Se arrastra desde el asa o desde el borde de la cabecera (no desde el título, que se edita).
                    if ((e.target as HTMLElement).closest("input,button")) return;
                    e.preventDefault();
                    const p = point(e);
                    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                    setDrag({ id: b.id, dx: p.x - b.x, dy: p.y - b.y, x: b.x, y: b.y });
                  }}
                >
                  <GripVertical className="gs-beat-grip" aria-hidden />
                  <input aria-label={tt("Título del beat")} value={b.title} onChange={(e) => patch(b.id, { title: e.target.value })} />
                  <button type="button" className="gs-beat-dot" title={tt("Cambiar color")} style={{ background: colorOf(b.color) }} onClick={() => { const keys = Object.keys(CARD_COLORS); patch(b.id, { color: keys[(keys.indexOf(b.color) + 1) % keys.length]! }); }} />
                </header>
                <textarea aria-label={tt("Descripción")} rows={3} value={b.text} placeholder={tt("Qué pasa, qué cambia…")} onChange={(e) => patch(b.id, { text: e.target.value })} />
                <footer>
                  <select aria-label={tt("Escena ligada")} value={b.sceneId ?? ""} onChange={(e) => patch(b.id, { sceneId: e.target.value || undefined })}>
                    <option value="">{tt("Sin escena")}</option>
                    {scenes.map((s) => <option key={s.id} value={s.id}>{sceneLabel(s)}</option>)}
                  </select>
                  {scene
                    ? <button type="button" className="st-tool" title={tt("Abrir la escena")} onClick={() => onOpenScene(scene.id)}><ArrowUpRight /></button>
                    : <button type="button" className="st-tool" title={tt("Crear una escena con este beat")} onClick={() => toScene(b)}><FilePlus2 /></button>}
                  <button type="button" className="st-tool" title={tt("Eliminar")} onClick={() => setBeats((bs) => bs.filter((x) => x.id !== b.id))}><Trash2 /></button>
                </footer>
              </article>
            );
          })}
          {!beats.length && <p className="gs-beats-empty">{tt("Doble clic en el lienzo para crear un beat, o empieza con una plantilla.")}</p>}
        </div>
      </div>
    </div></div>
  );
}

/* ---------- Línea de tiempo ---------- */

/**
 * Línea de tiempo de la trama: las escenas en orden, con ancho según su duración. Cada fila es una
 * trama (se activa o se quita en una escena con un clic) o un personaje (aparece donde habla o se le
 * nombra). La fila «Momento» guarda cuándo ocurre cada escena dentro de la historia.
 */
export function TimelineView({ onOpenScene }: { onOpenScene: (id: string) => void }) {
  const doc = useDoc();
  const scenes = useScenes();
  const plots = doc.plotlines ?? [];
  // Zoom inicial: el guion entero cabe en el ancho de la vista.
  const [zoom, setZoom] = useState(() => Math.max(3, Math.min(30, Math.floor(1000 / Math.max(1, scenes.reduce((n, s) => n + Math.max(1, s.eighths), 0))))));
  const [showCast, setShowCast] = useState(true);
  const cols = useMemo(() => timelineColumns(scenes, zoom), [scenes, zoom]);
  const total = cols.length ? cols.at(-1)!.x + cols.at(-1)!.w : 0;
  const cast = useMemo(() => {
    const count = new Map<string, number>();
    scenes.forEach((s) => s.characters.forEach((c) => count.set(c, (count.get(c) ?? 0) + 1)));
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }, [scenes]);
  const acts = useMemo(() => {
    const out: { act: string; x: number; w: number }[] = [];
    scenes.forEach((s, i) => {
      const c = cols[i]!;
      const last = out.at(-1);
      if (last && last.act === s.act) last.w += c.w; else out.push({ act: s.act, x: c.x, w: c.w });
    });
    return out;
  }, [scenes, cols]);

  const setPlots = (fn: (p: Plotline[]) => Plotline[]) => updateDoc((d) => ({ ...d, plotlines: fn(d.plotlines ?? []) }));
  const removePlot = (id: string) => updateDoc((d) => ({
    ...d,
    plotlines: (d.plotlines ?? []).filter((p) => p.id !== id),
    blocks: d.blocks.map((b) => (b.threads?.includes(id) ? { ...b, threads: b.threads.filter((t) => t !== id) } : b)),
  }));

  return (
    <div className="gs-view"><div className="gs-view-inner" style={{ maxWidth: "none" }}>
      <ViewHead title={tt("Línea de tiempo")} description={tt("Las escenas en orden, con su duración. Haz clic en una celda para marcar en qué escenas avanza cada trama; los personajes se rellenan solos.")}>
        <label className="flex items-center gap-2 text-xs">{tt("Zoom")}<input type="range" min={3} max={30} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} /></label>
        <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={showCast} onChange={(e) => setShowCast(e.target.checked)} /> {tt("Personajes")}</label>
        <button type="button" className="st-action is-primary" onClick={() => setPlots((p) => [...p, newPlotline(p)])}><Plus size={14} /> {tt("Nueva trama")}</button>
      </ViewHead>
      {!scenes.length ? <p className="text-sm text-muted-foreground">{tt("El guion aún no tiene escenas.")}</p> : (
        <div className="gs-tl">
          <div className="gs-tl-labels">
            <div className="gs-tl-h">{tt("Acto")}</div>
            <div className="gs-tl-h">{tt("Escena")}</div>
            <div className="gs-tl-h">{tt("Momento")}</div>
            {plots.map((p) => (
              <div key={p.id} className="gs-tl-label">
                <input type="color" aria-label={tt("Color de la trama")} value={p.color} onChange={(e) => setPlots((ps) => ps.map((x) => (x.id === p.id ? { ...x, color: e.target.value } : x)))} />
                <input aria-label={tt("Nombre de la trama")} value={p.name} onChange={(e) => setPlots((ps) => ps.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)))} />
                <button type="button" className="st-tool" title={tt("Eliminar la trama")} onClick={() => removePlot(p.id)}><Trash2 /></button>
              </div>
            ))}
            {!plots.length && <div className="gs-tl-label is-hint">{tt("Añade una trama →")}</div>}
            {showCast && cast.map((c) => <div key={c} className="gs-tl-label is-cast" title={c}>{c}</div>)}
          </div>
          <div className="gs-tl-scroll">
            <div className="gs-tl-grid" style={{ width: total }}>
              <div className="gs-tl-row is-head">{acts.map((a, i) => <div key={i} className="gs-tl-act" style={{ left: a.x, width: a.w }} title={a.act}>{a.act}</div>)}</div>
              <div className="gs-tl-row is-head">{scenes.map((s, i) => (
                <button key={s.id} type="button" className="gs-tl-scene" style={{ left: cols[i]!.x, width: cols[i]!.w, "--card-color": colorOf(s.color) } as React.CSSProperties} title={`${sceneLabel(s)}\n${s.synopsis || ""}\n${s.duration}`} onClick={() => onOpenScene(s.id)}>{s.number}</button>
              ))}</div>
              <div className="gs-tl-row">{scenes.map((s, i) => (
                <input key={s.id} className="gs-tl-time" style={{ left: cols[i]!.x, width: cols[i]!.w }} aria-label={tt("Momento de la escena {0}", s.number)} title={s.heading.storyTime || tt("Momento de la historia (día, año…)")} value={s.heading.storyTime ?? ""} placeholder="·" onChange={(e) => patchBlock(s.id, { storyTime: e.target.value || undefined })} />
              ))}</div>
              {plots.map((p) => (
                <div key={p.id} className="gs-tl-row">
                  {scenes.map((s, i) => {
                    const on = !!s.heading.threads?.includes(p.id);
                    return <button key={s.id} type="button" className={`gs-tl-cell ${on ? "is-on" : ""}`} style={{ left: cols[i]!.x, width: cols[i]!.w, "--plot": p.color } as React.CSSProperties} aria-pressed={on} title={tt("{0} · escena {1}", p.name, s.number)} onClick={() => patchBlock(s.id, { threads: toggleThread(s.heading.threads, p.id) })} />;
                  })}
                </div>
              ))}
              {!plots.length && <div className="gs-tl-row" />}
              {showCast && cast.map((c) => (
                <div key={c} className="gs-tl-row is-cast">
                  {scenes.map((s, i) => s.characters.includes(c) && <span key={s.id} className="gs-tl-dot" style={{ left: cols[i]!.x, width: cols[i]!.w }} title={tt("{0} · escena {1}", c, s.number)} />)}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div></div>
  );
}
