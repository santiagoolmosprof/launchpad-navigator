import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ClipboardCopy, Download, FileSpreadsheet, FileText, ImagePlus, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { copyTable, downloadCsv, downloadXlsx, fileSlug, type SheetData } from "@/suite/sheets";
import { callSheet, castList, dood, place, STRIP_LABELS, stripKind } from "../lib/production-docs";
import { allReports, doodSheet } from "../lib/reports";
import { reportRows } from "../lib/export";
import { exportStoryboard, moveSceneToDay } from "../lib/production";
import { updateDoc, useDoc, useScenes } from "../lib/store";
import type { BreakdownCategory, CallInfo, CastCall, Shot, ShootingDay } from "../lib/types";
import { BREAKDOWN_COLORS, exportCSV, exportPDF, formatEighths, uid } from "../lib/utils";
import { ViewHead } from "../ui";

const slug = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-");

function SceneList({ current, onPick, badge }: { current: string | null; onPick: (id: string) => void; badge?: (id: string) => number }) {
  const scenes = useScenes();
  return (
    <div className="gs-list max-h-[70vh] overflow-y-auto pr-1">
      {scenes.map((s) => (
        <button key={s.id} type="button" className={`gs-row text-left ${current === s.id ? "is-on" : ""}`} onClick={() => onPick(s.id)}>
          <span className="w-7 font-mono text-[11px] st-muted">{s.number}</span>
          <span className="flex-1 truncate" style={{ fontFamily: "var(--font-script)", fontSize: 12 }}>{s.heading.text}</span>
          {badge && badge(s.id) > 0 && <span className="gs-chip">{badge(s.id)}</span>}
        </button>
      ))}
    </div>
  );
}

/** Desglose: selecciona texto de la escena y márcalo con una categoría de producción. */
export function BreakdownView() {
  const doc = useDoc();
  const scenes = useScenes();
  const [sel, setSel] = useState<string | null>(null);
  const scene = scenes.find((s) => s.id === sel) ?? scenes[0];
  const ids = new Set(scene?.blocks.map((b) => b.id));
  const tags = doc.breakdown.filter((t) => ids.has(t.blockId));
  const tag = (category: BreakdownCategory) => {
    const s = window.getSelection();
    const text = s?.toString().trim();
    const el = (s?.anchorNode?.parentElement as HTMLElement | null)?.closest("[data-block]") as HTMLElement | null;
    if (!text || !el) return;
    updateDoc((d) => ({ ...d, breakdown: [...d.breakdown, { id: uid("tag"), blockId: el.dataset.block!, text, category }] }));
    s?.removeAllRanges();
  };
  const highlight = (blockId: string, text: string) => {
    const own = doc.breakdown.filter((t) => t.blockId === blockId && t.text);
    if (!own.length) return text;
    const re = new RegExp(`(${own.map((t) => t.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
    return text.split(re).map((part, i) => {
      const t = own.find((x) => x.text.toLowerCase() === part.toLowerCase());
      return t ? <mark key={i} className="gs-tag" style={{ background: BREAKDOWN_COLORS[t.category] }} title={t.category}>{part}</mark> : part;
    });
  };
  const exportAll = () => {
    const rows = doc.breakdown.map((t) => { const s = scenes.find((x) => x.blocks.some((b) => b.id === t.blockId)); return [s?.number ?? "", t.category, t.text]; });
    void exportCSV(`${slug(doc.title)}-desglose.csv`, ["Escena", "Categoría", "Elemento"], rows);
  };
  return (
    <div className="gs-view"><div className="gs-view-inner">
      <ViewHead title="Desglose" description="Selecciona una palabra o frase del texto y pulsa una categoría para añadirla al desglose de la escena.">
        <button type="button" className="st-action" disabled={!scene} onClick={() => scene && void import("../lib/production-pdf").then((m) => m.exportBreakdownSheets(doc, [scene.id]))}><FileText /> Hoja de la escena</button>
        <button type="button" className="st-action" onClick={() => void import("../lib/production-pdf").then((m) => m.exportBreakdownSheets(doc))}><FileText /> Todas las hojas</button>
        <button type="button" className="st-action" onClick={exportAll}><Download /> CSV</button>
      </ViewHead>
      <div className="grid gap-5 lg:grid-cols-[260px_1fr_260px]">
        <SceneList current={scene?.id ?? null} onPick={setSel} badge={(id) => { const s = scenes.find((x) => x.id === id); const b = new Set(s?.blocks.map((x) => x.id)); return doc.breakdown.filter((t) => b.has(t.blockId)).length; }} />
        <div className="gs-card-panel p-6 gs-read">
          {scene ? scene.blocks.map((b) => (
            <p key={b.id} data-block={b.id} className={b.type === "character" ? "mt-3 pl-[30%]" : b.type === "dialogue" ? "pl-[15%] pr-[15%]" : b.type === "parenthetical" ? "pl-[22%]" : "mt-3"} style={{ fontWeight: b.type === "sceneHeading" ? 700 : 400 }}>{highlight(b.id, b.text)}</p>
          )) : <p className="st-muted">No hay escenas.</p>}
        </div>
        <div className="flex flex-col gap-3">
          <div className="gs-card-panel p-3"><div className="st-section-title mb-2">Marcar selección como</div>
            <div className="flex flex-wrap gap-1">{(Object.keys(BREAKDOWN_COLORS) as BreakdownCategory[]).map((c) => (
              <button key={c} type="button" className="gs-chip" style={{ background: BREAKDOWN_COLORS[c] }} onMouseDown={(e) => e.preventDefault()} onClick={() => tag(c)}>{c}</button>
            ))}</div>
          </div>
          <div className="gs-card-panel p-3"><div className="st-section-title mb-2">Elementos de la escena</div>
            {tags.length ? tags.map((t) => (
              <div key={t.id} className="flex items-center gap-2 py-1 text-xs"><i className="size-2.5 rounded-full" style={{ background: BREAKDOWN_COLORS[t.category] }} /><span className="flex-1">{t.text}<span className="st-muted"> · {t.category}</span></span>
                <button type="button" className="st-tool is-danger !h-6 !min-w-6" aria-label="Quitar" onClick={() => updateDoc((d) => ({ ...d, breakdown: d.breakdown.filter((x) => x.id !== t.id) }))}><X /></button></div>
            )) : <p className="st-muted text-xs">Sin elementos marcados.</p>}
          </div>
        </div>
      </div>
    </div></div>
  );
}

const SIZES = ["Gran general", "General", "Plano medio", "Plano americano", "Primer plano", "Primerísimo primer plano", "Detalle", "Plano secuencia"];

/** Lista de planos por escena. */
export function ShotsView() {
  const doc = useDoc();
  const scenes = useScenes();
  const [sel, setSel] = useState<string | null>(null);
  const scene = scenes.find((s) => s.id === sel) ?? scenes[0];
  const shots = doc.shots.filter((s) => s.sceneId === scene?.id);
  const set = (id: string, p: Partial<Shot>) => updateDoc((d) => ({ ...d, shots: d.shots.map((s) => (s.id === id ? { ...s, ...p } : s)) }));
  const exportAll = (pdf: boolean) => {
    const headers = ["Escena", "Plano", "Tamaño", "Ángulo", "Movimiento", "Lente", "Descripción", "Seg."];
    const rows = doc.shots.map((s) => [scenes.find((x) => x.id === s.sceneId)?.number ?? "", s.number, s.size, s.angle, s.movement, s.lens, s.description, s.duration]);
    if (pdf) void exportPDF(`${slug(doc.title)}-planos.pdf`, `${doc.title} · Lista de planos`, headers, rows); else void exportCSV(`${slug(doc.title)}-planos.csv`, headers, rows);
  };
  return (
    <div className="gs-view"><div className="gs-view-inner">
      <ViewHead title="Planos" description="Planifica los planos de cada escena. Aparecen también en el storyboard.">
        <button type="button" className="st-action" onClick={() => exportAll(false)}><Download /> CSV</button>
        <button type="button" className="st-action" onClick={() => exportAll(true)}><FileText /> PDF</button>
      </ViewHead>
      <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
        <SceneList current={scene?.id ?? null} onPick={setSel} badge={(id) => doc.shots.filter((s) => s.sceneId === id).length} />
        <div className="gs-card-panel overflow-auto">
          <table className="gs-table">
            <thead><tr><th style={{ width: 48 }}>N.º</th><th>Tamaño</th><th>Ángulo</th><th>Movimiento</th><th style={{ width: 70 }}>Lente</th><th>Descripción</th><th style={{ width: 56 }}>Seg.</th><th style={{ width: 36 }} /></tr></thead>
            <tbody>
              {shots.map((s) => (
                <tr key={s.id}>
                  <td><input aria-label="Número" value={s.number} onChange={(e) => set(s.id, { number: e.target.value })} /></td>
                  <td><select aria-label="Tamaño" value={s.size} onChange={(e) => set(s.id, { size: e.target.value })}>{Array.from(new Set([...SIZES, s.size])).map((x) => <option key={x}>{x}</option>)}</select></td>
                  <td><input aria-label="Ángulo" value={s.angle} onChange={(e) => set(s.id, { angle: e.target.value })} /></td>
                  <td><input aria-label="Movimiento" value={s.movement} onChange={(e) => set(s.id, { movement: e.target.value })} /></td>
                  <td><input aria-label="Lente" value={s.lens} onChange={(e) => set(s.id, { lens: e.target.value })} /></td>
                  <td><textarea rows={2} aria-label="Descripción" value={s.description} onChange={(e) => set(s.id, { description: e.target.value })} /></td>
                  <td><input aria-label="Duración" type="number" min={0} value={s.duration} onChange={(e) => set(s.id, { duration: Number(e.target.value) })} /></td>
                  <td><button type="button" className="st-tool is-danger" aria-label="Eliminar plano" onClick={() => updateDoc((d) => ({ ...d, shots: d.shots.filter((x) => x.id !== s.id) }))}><Trash2 /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="p-3"><button type="button" className="st-action" disabled={!scene} onClick={() => scene && updateDoc((d) => ({ ...d, shots: [...d.shots, { id: uid("shot"), sceneId: scene.id, number: String(shots.length + 1), size: "Plano medio", angle: "Frontal", movement: "Fijo", lens: "35 mm", description: "", duration: 5 }] }))}><Plus /> Añadir plano</button></div>
        </div>
      </div>
    </div></div>
  );
}

/** Storyboard: una viñeta por plano, con imagen y pie. */
export function StoryboardView() {
  const doc = useDoc();
  const scenes = useScenes();
  const upload = (shotId: string, file: File) => {
    const r = new FileReader();
    r.onload = () => updateDoc((d) => ({ ...d, storyboards: { ...d.storyboards, [shotId]: { shotId, caption: d.storyboards[shotId]?.caption ?? "", image: String(r.result) } } }));
    r.readAsDataURL(file);
  };
  return (
    <div className="gs-view"><div className="gs-view-inner">
      <ViewHead title="Storyboard" description="Cada plano de la lista de planos tiene su viñeta. Sube un dibujo o una foto de referencia.">
        {([2, 4, 6] as const).map((n) => <button key={n} type="button" className="st-action" disabled={!doc.shots.length} onClick={() => void exportStoryboard(doc, n)}><FileText /> PDF {n} por página</button>)}
      </ViewHead>
      {!doc.shots.length && <div className="st-empty">Añade planos en la pestaña Planos para empezar el storyboard.</div>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {doc.shots.map((s) => {
          const p = doc.storyboards[s.id];
          const sc = scenes.find((x) => x.id === s.sceneId);
          return (
            <figure key={s.id} className="gs-card-panel overflow-hidden">
              <label className="relative grid aspect-video cursor-pointer place-items-center bg-[var(--stage)]" title="Cambiar imagen">
                {p?.image ? <img src={p.image} alt={`Plano ${s.number}`} className="size-full object-cover" /> : <span className="st-muted flex flex-col items-center gap-1 text-xs"><ImagePlus size={20} />Subir imagen</span>}
                <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(s.id, f); e.target.value = ""; }} />
              </label>
              <figcaption className="p-3">
                <div className="text-[11px] font-semibold uppercase st-muted">Esc. {sc?.number ?? "—"} · Plano {s.number} · {s.size}</div>
                <textarea className="mt-1 w-full resize-none bg-transparent text-xs outline-none" rows={2} aria-label="Pie de la viñeta" placeholder={s.description || "Pie de la viñeta"} value={p?.caption ?? ""} onChange={(e) => updateDoc((d) => ({ ...d, storyboards: { ...d.storyboards, [s.id]: { shotId: s.id, image: d.storyboards[s.id]?.image, caption: e.target.value } } }))} />
              </figcaption>
            </figure>
          );
        })}
      </div>
    </div></div>
  );
}

/** Plan de rodaje: tiras de escenas que se arrastran a cada jornada, con hoja de citación. */
export function ScheduleView() {
  const doc = useDoc();
  const scenes = useScenes();
  const [drag, setDrag] = useState<string | null>(null);
  const [sheetDay, setSheetDay] = useState<string | null>(null);
  const castIds = useMemo(() => new Map(castList(doc).map((c) => [c.name, c.id])), [doc]);
  const assigned = new Set(doc.days.flatMap((d) => d.sceneIds));
  const free = scenes.filter((s) => !assigned.has(s.id));
  const move = (dayId: string | null, beforeId?: string) => { if (drag) updateDoc((d) => ({ ...d, days: moveSceneToDay(d.days, drag, dayId, beforeId) })); setDrag(null); };
  const setDay = (id: string, p: Partial<ShootingDay>) => updateDoc((d) => ({ ...d, days: d.days.map((x) => (x.id === id ? { ...x, ...p } : x)) }));
  const strip = (id: string, dayId: string | null) => {
    const s = scenes.find((x) => x.id === id);
    if (!s) return null;
    const kind = stripKind(s);
    return (
      <div key={id} className={`gs-strip is-${kind}`} title={`${STRIP_LABELS[kind]} · ${s.heading.text}`} draggable onDragStart={() => setDrag(id)} onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); move(dayId, id); }}>
        <strong className="font-mono text-[11px]">{s.number}</strong><span className="text-[10px] st-muted whitespace-nowrap">{STRIP_LABELS[kind]}</span>
        <span className="truncate">{place(s)}<span className="st-muted"> · {s.characters.map((c) => castIds.get(c) ?? c).join(", ")}</span></span>
        <span className="font-mono text-[11px]">{formatEighths(s.eighths)}</span>
      </div>
    );
  };
  return (
    <div className="gs-view"><div className="gs-view-inner" style={{ maxWidth: 1400 }}>
      <ViewHead title="Plan de rodaje" description="Arrastra las tiras a cada jornada. Colores estándar: blanco INT/DÍA, amarillo EXT/DÍA, azul INT/NOCHE y verde EXT/NOCHE. Los números son los del reparto.">
        <button type="button" className="st-action" onClick={() => void import("../lib/production-pdf").then((m) => m.exportStripboard(doc))}><FileText /> Tiras (PDF)</button>
        <button type="button" className="st-action is-primary" onClick={() => updateDoc((d) => ({ ...d, days: [...d.days, { id: uid("day"), name: `Jornada ${d.days.length + 1}`, date: new Date().toISOString().slice(0, 10), callTime: "08:00", location: "", notes: "", sceneIds: [] }] }))}><Plus /> Nueva jornada</button>
      </ViewHead>
      <div className="grid gap-4 lg:grid-cols-[minmax(260px,320px)_1fr]">
        <section className="gs-column" onDragOver={(e) => e.preventDefault()} onDrop={() => move(null)}>
          <div className="gs-column-head"><span>Sin programar · {free.length}</span></div>
          {free.map((s) => strip(s.id, null))}
        </section>
        <div className="grid content-start gap-4 md:grid-cols-2">
          {!doc.days.length && <div className="st-empty md:col-span-2">Crea una jornada con «Nueva jornada» y arrastra aquí las escenas que se rodarán ese día.</div>}
          {doc.days.map((day) => {
            const total = day.sceneIds.reduce((n, id) => n + (scenes.find((s) => s.id === id)?.eighths ?? 0), 0);
            return (
              <section key={day.id} className="gs-column" onDragOver={(e) => e.preventDefault()} onDrop={() => move(day.id)}>
                <div className="flex items-center gap-2">
                  <input className="st-input !h-7 flex-1 font-semibold" aria-label="Nombre de la jornada" value={day.name} onChange={(e) => setDay(day.id, { name: e.target.value })} />
                  <span className="gs-chip">{formatEighths(total)} pág.</span>
                  <button type="button" className="st-tool is-danger" aria-label="Eliminar jornada" onClick={() => updateDoc((d) => ({ ...d, days: d.days.filter((x) => x.id !== day.id) }))}><Trash2 /></button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input className="st-input !h-7 text-xs" type="date" aria-label="Fecha" value={day.date} onChange={(e) => setDay(day.id, { date: e.target.value })} />
                  <input className="st-input !h-7 text-xs" type="time" aria-label="Citación" value={day.callTime} onChange={(e) => setDay(day.id, { callTime: e.target.value })} />
                  <input className="st-input !h-7 col-span-2 text-xs" placeholder="Localización" aria-label="Localización" value={day.location} onChange={(e) => setDay(day.id, { location: e.target.value })} />
                </div>
                {day.sceneIds.map((id) => strip(id, day.id))}
                {!day.sceneIds.length && <p className="st-muted py-3 text-center text-xs">Suelta aquí escenas</p>}
                <textarea className="st-input text-xs" rows={2} placeholder="Notas para la hoja de citación" value={day.notes} onChange={(e) => setDay(day.id, { notes: e.target.value })} />
                <button type="button" className="st-action" onClick={() => setSheetDay(day.id)}><FileText /> Hoja de citación…</button>
              </section>
            );
          })}
        </div>
      </div>
      {sheetDay && <CallSheetDialog dayId={sheetDay} onClose={() => setSheetDay(null)} />}
    </div></div>
  );
}

/** Editor de la hoja de citación: datos de la jornada y horas de cada intérprete; descarga en PDF. */
function CallSheetDialog({ dayId, onClose }: { dayId: string; onClose: () => void }) {
  const doc = useDoc();
  const cs = useMemo(() => callSheet(doc, dayId), [doc, dayId]);
  if (!cs) return null;
  const info = cs.day.info ?? {};
  const setInfo = (p: Partial<CallInfo>) => updateDoc((d) => ({ ...d, days: d.days.map((x) => (x.id === dayId ? { ...x, info: { ...x.info, ...p } } : x)) }));
  const setCall = (name: string, p: Partial<CastCall>) => updateDoc((d) => ({ ...d, days: d.days.map((x) => (x.id === dayId ? { ...x, calls: { ...x.calls, [name]: { ...x.calls?.[name], ...p } } } : x)) }));
  const field = (k: keyof CallInfo, label: string, type = "text") => (
    <label className="gs-field">{label}<input className="st-input" type={type} value={info[k] ?? ""} onChange={(e) => setInfo({ [k]: e.target.value })} /></label>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog max-h-[88vh] max-w-3xl overflow-auto">
        <DialogTitle>Hoja de citación · Jornada {cs.dayNumber} de {cs.totalDays}</DialogTitle>
        <DialogDescription>{cs.day.name} · {cs.scenes.length} escenas · {formatEighths(cs.pages)} pág. Las escenas, el reparto y las necesidades salen del plan de rodaje y del desglose.</DialogDescription>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 md:grid-cols-4">
          {field("crewCall", "Citación equipo", "time")}{field("shootingCall", "Primer plano", "time")}{field("sunrise", "Amanecer", "time")}{field("sunset", "Atardecer", "time")}
          <div className="col-span-2">{field("address", "Dirección del set")}</div><div className="col-span-2">{field("parking", "Aparcamiento")}</div>
          <div className="col-span-2">{field("hospital", "Hospital más cercano")}</div><div className="col-span-2">{field("weather", "Previsión del tiempo")}</div>
          <div className="col-span-2">{field("director", "Director/a")}</div><div className="col-span-2">{field("producer", "Producción")}</div>
        </div>
        <div className="st-section-title mt-3">Reparto citado</div>
        {cs.cast.length ? (
          <table className="gs-table"><thead><tr><th>Nº</th><th>Personaje</th><th>Intérprete</th><th>Estado</th><th>Citación</th><th>Maq. y pel.</th><th>En set</th></tr></thead>
            <tbody>{cs.cast.map((c) => (
              <tr key={c.member.name}>
                <td className="font-mono">{c.member.id}</td><td>{c.member.name}</td><td className="st-muted">{c.member.actor || "—"}</td><td className="font-mono">{c.code}</td>
                <td><input type="time" aria-label={`Citación de ${c.member.name}`} value={c.call} onChange={(e) => setCall(c.member.name, { call: e.target.value })} /></td>
                <td><input type="time" aria-label={`Maquillaje de ${c.member.name}`} value={c.makeup} onChange={(e) => setCall(c.member.name, { makeup: e.target.value })} /></td>
                <td><input type="time" aria-label={`En set ${c.member.name}`} value={c.set} onChange={(e) => setCall(c.member.name, { set: e.target.value })} /></td>
              </tr>
            ))}</tbody></table>
        ) : <p className="st-muted text-xs">Ningún personaje con diálogo en las escenas de esta jornada.</p>}
        <p className="st-muted text-xs">Los intérpretes se indican en Planificar › Personajes.{cs.needs.length ? ` Necesidades: ${cs.needs.map(([c, i]) => `${c} (${i.length})`).join(", ")}.` : ""}</p>
        <div className="st-dialog-actions">
          <button type="button" className="st-action" onClick={onClose}>Cerrar</button>
          <button type="button" className="st-action is-primary" onClick={() => void import("../lib/production-pdf").then((m) => m.exportCallSheetPdf(doc, dayId))}><FileText /> Descargar PDF</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Botones comunes para llevar una tabla a una hoja de cálculo. */
export function SheetButtons({ data, filename, book }: { data: SheetData; filename: string; book?: () => SheetData[] }) {
  return <>
    <button type="button" className="st-action" title="Copiar como tabla para pegar en Excel, Numbers, Sheets o Folio" onClick={() => void copyTable(data).then(() => toast.success("Tabla copiada"), () => toast.error("No se pudo copiar"))}><ClipboardCopy /> Copiar tabla</button>
    <button type="button" className="st-action" onClick={() => void downloadXlsx(filename, book ? book() : [data])}><FileSpreadsheet /> XLSX</button>
    <button type="button" className="st-action" onClick={() => downloadCsv(filename, data)}><Download /> CSV</button>
  </>;
}

/** Day Out of Days: qué días trabaja cada intérprete (SW, W, WF, SWF, H). */
export function DoodView() {
  const doc = useDoc();
  const { days, rows } = useMemo(() => dood(doc), [doc]);
  const sheet = useMemo(() => doodSheet(doc), [doc]);
  return (
    <div className="gs-view"><div className="gs-view-inner" style={{ maxWidth: 1400 }}>
      <ViewHead title="Day Out of Days" description="Calculado a partir del plan de rodaje: SW empieza, W trabaja, WF termina, SWF empieza y termina el mismo día, H en espera entre jornadas.">
        <button type="button" className="st-action" onClick={() => void import("../lib/production-pdf").then((m) => m.exportDood(doc))}><FileText /> PDF</button>
        <SheetButtons data={sheet} filename={`${fileSlug(doc.title)}-dood`} />
      </ViewHead>
      {!days.length ? <div className="st-empty">Crea jornadas y asígnales escenas en Plan de rodaje para calcular el DOOD.</div> : (
        <div className="gs-card-panel overflow-auto">
          <table className="gs-table gs-dood">
            <thead><tr><th>Nº</th><th>Personaje</th><th>Intérprete</th>{days.map((d, i) => <th key={d.id} title={d.name} className="text-center">J{i + 1}<br /><span className="font-normal">{d.date.slice(5).split("-").reverse().join("/")}</span></th>)}<th>Trab.</th><th>Espera</th><th>Total</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.cast.name}><td className="font-mono">{r.cast.id}</td><td>{r.cast.name}</td><td className="st-muted">{r.cast.actor || "—"}</td>
                {r.codes.map((c, i) => <td key={i} className={`gs-dood-cell is-${c || "none"}`}>{c}</td>)}
                <td className="font-mono">{r.work}</td><td className="font-mono">{r.hold}</td><td className="font-mono">{r.total}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div></div>
  );
}

/** Informes de escenas, personajes y localizaciones. */
export function ReportsView() {
  const doc = useDoc();
  const [kind, setKind] = useState<"scenes" | "characters" | "locations">("scenes");
  const { headers, rows } = useMemo(() => reportRows(doc, kind), [doc, kind]);
  const name = { scenes: "Escenas", characters: "Personajes", locations: "Localizaciones" }[kind];
  return (
    <div className="gs-view"><div className="gs-view-inner">
      <ViewHead title="Informes" description="Listados para producción, actualizados con el guion.">
        <div className="st-modes">{(["scenes", "characters", "locations"] as const).map((k) => <button key={k} type="button" className={`st-mode ${kind === k ? "is-on" : ""}`} onClick={() => setKind(k)}>{{ scenes: "Escenas", characters: "Personajes", locations: "Localizaciones" }[k]}</button>)}</div>
        <SheetButtons data={{ name, headers, rows }} filename={`${slug(doc.title)}-${slug(name)}`} />
        <button type="button" className="st-action" title="Un libro con todos los informes, el desglose, el plan de rodaje y el DOOD, una hoja por informe" onClick={() => void downloadXlsx(`${slug(doc.title)}-produccion`, allReports(doc))}><FileSpreadsheet /> Libro completo</button>
        <button type="button" className="st-action" onClick={() => void exportPDF(`${slug(doc.title)}-${slug(name)}.pdf`, `${doc.title} · ${name}`, headers, rows)}><FileText /> PDF</button>
      </ViewHead>
      <div className="gs-card-panel overflow-auto">
        <table className="gs-table"><thead><tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table>
      </div>
    </div></div>
  );
}

/** Guion a dos columnas (vídeo / audio) para publicidad, documental y piezas de TV. */
export function AVView() {
  const doc = useDoc();
  const set = (id: string, p: Partial<(typeof doc.avRows)[number]>) => updateDoc((d) => ({ ...d, avRows: d.avRows.map((r) => (r.id === id ? { ...r, ...p } : r)) }));
  const moveRow = (i: number, dir: -1 | 1) => updateDoc((d) => { const rows = [...d.avRows]; const [r] = rows.splice(i, 1); rows.splice(i + dir, 0, r); return { ...d, avRows: rows }; });
  const total = doc.avRows.reduce((n, r) => n + (r.duration || 0), 0);
  return (
    <div className="gs-view"><div className="gs-view-inner">
      <ViewHead title="Guion a dos columnas" description={`Formato audiovisual: imagen a la izquierda, sonido a la derecha. Duración total: ${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}.`}>
        <button type="button" className="st-action" onClick={() => void exportPDF(`${slug(doc.title)}-av.pdf`, `${doc.title} · Guion AV`, ["#", "Vídeo", "Audio", "Seg."], doc.avRows.map((r, i) => [i + 1, r.video, r.audio, r.duration]))}><FileText /> PDF</button>
      </ViewHead>
      <div className="gs-card-panel overflow-auto gs-av">
        <table className="gs-table">
          <thead><tr><th style={{ width: 36 }}>#</th><th>Vídeo</th><th>Audio</th><th style={{ width: 70 }}>Seg.</th><th style={{ width: 96 }} /></tr></thead>
          <tbody>
            {doc.avRows.map((r, i) => (
              <tr key={r.id}>
                <td className="st-muted">{i + 1}</td>
                <td><textarea aria-label="Vídeo" value={r.video} onChange={(e) => set(r.id, { video: e.target.value })} /></td>
                <td><textarea aria-label="Audio" value={r.audio} onChange={(e) => set(r.id, { audio: e.target.value })} /></td>
                <td><input type="number" min={0} aria-label="Segundos" value={r.duration} onChange={(e) => set(r.id, { duration: Number(e.target.value) })} /></td>
                <td><div className="flex">
                  <button type="button" className="st-tool" aria-label="Subir" disabled={i === 0} onClick={() => moveRow(i, -1)}><ArrowUp /></button>
                  <button type="button" className="st-tool" aria-label="Bajar" disabled={i === doc.avRows.length - 1} onClick={() => moveRow(i, 1)}><ArrowDown /></button>
                  <button type="button" className="st-tool is-danger" aria-label="Eliminar fila" onClick={() => updateDoc((d) => ({ ...d, avRows: d.avRows.filter((x) => x.id !== r.id) }))}><Trash2 /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="p-3"><button type="button" className="st-action" onClick={() => updateDoc((d) => ({ ...d, avRows: [...d.avRows, { id: uid("av"), video: "", audio: "", duration: 5 }] }))}><Plus /> Añadir fila</button></div>
      </div>
    </div></div>
  );
}
