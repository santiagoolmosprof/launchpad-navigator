import { useMemo, useState } from "react";
import { ArrowRight, Lightbulb, Plus, Trash2 } from "lucide-react";
import { createSnapshot, patchBlock, patchDoc, updateDoc, useDoc, useScenes } from "../lib/store";
import type { Profile, Scene } from "../lib/types";
import { documentCharacters, documentLocations, formatEighths, renameEverywhere, reorderScenes, uid } from "../lib/utils";
import { colorOf, ColorPicker, PromptDialog, ViewHead } from "../ui";

import { tt } from "@/suite/i18n";
const ACTS = ["ACTO I", "ACTO II", "ACTO III"];

/** Tarjetas: escenas por acto, se reordenan arrastrando; las ideas sueltas viven en su columna. */
export function BoardView({ onOpenScene }: { onOpenScene: (id: string) => void }) {
  const doc = useDoc();
  const scenes = useScenes();
  const [drag, setDrag] = useState<{ kind: "scene" | "idea"; id: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const acts = Array.from(new Set([...ACTS, ...scenes.map((s) => s.act), ...doc.ideas.map((i) => i.act).filter((a) => a !== "IDEAS")]));

  const dropScene = (targetId: string | null, act: string) => {
    if (!drag) return;
    if (drag.kind === "idea") {
      const idea = doc.ideas.find((i) => i.id === drag.id);
      if (!idea) return;
      if (act === "IDEAS") { updateDoc((d) => ({ ...d, ideas: d.ideas.map((i) => (i.id === idea.id ? { ...i, act } : i)) })); }
      else convertIdea(idea.id, act, targetId);
      return;
    }
    if (act === "IDEAS") return;
    const ids = scenes.map((s) => s.id).filter((id) => id !== drag.id);
    if (targetId) ids.splice(ids.indexOf(targetId), 0, drag.id);
    else { const last = [...scenes].reverse().find((s) => s.act === act && s.id !== drag.id); ids.splice(last ? ids.indexOf(last.id) + 1 : ids.length, 0, drag.id); }
    const actBy = Object.fromEntries(scenes.map((s) => [s.id, s.id === drag.id ? act : s.act]));
    updateDoc((d) => ({ ...d, blocks: reorderScenes(d.blocks, ids, actBy) }));
  };

  const addScene = (act: string) => {
    const id = uid("scene");
    updateDoc((d) => {
      const actBy = Object.fromEntries(scenes.map((s) => [s.id, s.act]));
      const blocks = [...d.blocks, { id, type: "sceneHeading" as const, text: "INT. NUEVA LOCALIZACIÓN - DÍA", act, synopsis: "", color: "slate" }, { id: uid("b"), type: "action" as const, text: "" }];
      const order = [...scenes.map((s) => s.id)];
      const last = [...scenes].reverse().find((s) => s.act === act);
      order.splice(last ? order.indexOf(last.id) + 1 : order.length, 0, id);
      return { ...d, blocks: reorderScenes(blocks, order, { ...actBy, [id]: act }) };
    });
  };

  const convertIdea = (ideaId: string, act: string, beforeId: string | null) => {
    const idea = doc.ideas.find((i) => i.id === ideaId);
    if (!idea) return;
    const id = uid("scene");
    updateDoc((d) => {
      const actBy = Object.fromEntries(scenes.map((s) => [s.id, s.act]));
      const blocks = [...d.blocks, { id, type: "sceneHeading" as const, text: `INT. ${idea.title.toUpperCase()} - DÍA`, act, synopsis: idea.synopsis, color: idea.color }, { id: uid("b"), type: "action" as const, text: "" }];
      const order = scenes.map((s) => s.id);
      if (beforeId) order.splice(order.indexOf(beforeId), 0, id);
      else { const last = [...scenes].reverse().find((s) => s.act === act); order.splice(last ? order.indexOf(last.id) + 1 : order.length, 0, id); }
      return { ...d, ideas: d.ideas.filter((i) => i.id !== ideaId), blocks: reorderScenes(blocks, order, { ...actBy, [id]: act }) };
    });
  };

  const columnProps = (act: string) => ({
    className: `gs-column ${over === act ? "is-over" : ""}`,
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(act); },
    onDragLeave: () => setOver(null),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); dropScene(null, act); setDrag(null); },
  });

  return (
    <div className="gs-view"><div className="gs-view-inner" style={{ maxWidth: "none" }}>
      <ViewHead title={tt("Tarjetas")} description={tt("Cada tarjeta es una escena. Arrástralas para cambiar el orden o el acto: el guion se reordena con ellas. Las ideas se convierten en escenas al soltarlas en un acto.")} />
      <div className="gs-board">
        {acts.map((act) => (
          <section key={act} {...columnProps(act)} aria-label={act}>
            <div className="gs-column-head"><span>{act} · {scenes.filter((s) => s.act === act).length}</span><button type="button" className="st-tool" title={tt("Nueva escena")} onClick={() => addScene(act)}><Plus /></button></div>
            {scenes.filter((s) => s.act === act).map((s) => <SceneCard key={s.id} s={s} onOpen={() => onOpenScene(s.id)} drag={() => setDrag({ kind: "scene", id: s.id })} drop={() => { dropScene(s.id, act); setDrag(null); }} />)}
            {doc.ideas.filter((i) => i.act === act).map((i) => <IdeaCard key={i.id} id={i.id} />)}
          </section>
        ))}
        <section {...columnProps("IDEAS")} aria-label={tt("Ideas")}>
          <div className="gs-column-head"><span><Lightbulb size={12} className="mr-1 inline" />{tt("Ideas ·")} {doc.ideas.filter((i) => i.act === "IDEAS").length}</span>
            <button type="button" className="st-tool" title={tt("Nueva idea")} onClick={() => updateDoc((d) => ({ ...d, ideas: [...d.ideas, { id: uid("idea"), title: tt("Nueva idea"), synopsis: "", color: "lilac", act: "IDEAS" }] }))}><Plus /></button></div>
          {doc.ideas.filter((i) => i.act === "IDEAS").map((i) => (
            <div key={i.id} draggable onDragStart={() => setDrag({ kind: "idea", id: i.id })}><IdeaCard id={i.id} /></div>
          ))}
        </section>
      </div>
    </div></div>
  );
}

function SceneCard({ s, onOpen, drag, drop }: { s: Scene; onOpen: () => void; drag: () => void; drop: () => void }) {
  const [over, setOver] = useState(false);
  return (
    <article className={`gs-card ${over ? "is-drop" : ""}`} style={{ "--card-color": colorOf(s.color) } as React.CSSProperties} draggable
      onDragStart={drag} onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); drop(); }}>
      <div className="t"><span className="n">{s.number}</span><span className="flex-1">{s.heading.text}</span>
        <button type="button" className="st-tool !min-w-6 !h-6" title={tt("Abrir en el guion")} onClick={onOpen}><ArrowRight /></button></div>
      <textarea rows={3} aria-label={tt("Sinopsis")} placeholder={tt("Sinopsis…")} value={s.heading.synopsis ?? ""} onChange={(e) => patchBlock(s.id, { synopsis: e.target.value })} />
      <div className="m"><span>p. {s.pageLabel}</span><span>{formatEighths(s.eighths)} {tt("pág.")}</span>{s.characters.length > 0 && <span className="truncate">{s.characters.join(", ")}</span>}</div>
    </article>
  );
}

function IdeaCard({ id }: { id: string }) {
  const doc = useDoc();
  const idea = doc.ideas.find((i) => i.id === id);
  if (!idea) return null;
  const set = (p: Partial<typeof idea>) => updateDoc((d) => ({ ...d, ideas: d.ideas.map((i) => (i.id === id ? { ...i, ...p } : i)) }));
  return (
    <article className="gs-card is-idea" style={{ "--card-color": colorOf(idea.color) } as React.CSSProperties}>
      <div className="t"><input className="flex-1 bg-transparent font-semibold uppercase outline-none" aria-label={tt("Título de la idea")} value={idea.title} onChange={(e) => set({ title: e.target.value })} />
        <button type="button" className="st-tool is-danger !min-w-6 !h-6" title={tt("Eliminar idea")} onClick={() => updateDoc((d) => ({ ...d, ideas: d.ideas.filter((i) => i.id !== id) }))}><Trash2 /></button></div>
      <textarea rows={2} aria-label={tt("Descripción")} placeholder={tt("Describe la idea…")} value={idea.synopsis} onChange={(e) => set({ synopsis: e.target.value })} />
      <ColorPicker value={idea.color} onChange={(c) => set({ color: c })} />
    </article>
  );
}

/** Esquema: escaleta editable con sinopsis, página y duración de cada escena. */
export function OutlineView({ onOpenScene }: { onOpenScene: (id: string) => void }) {
  const scenes = useScenes();
  const total = scenes.reduce((n, s) => n + s.eighths, 0);
  return (
    <div className="gs-view"><div className="gs-view-inner">
      <ViewHead title={tt("Escaleta")} description={tt("{0} escenas · {1} páginas aprox. Edita las sinopsis aquí; los encabezados se cambian en el guion.", scenes.length, formatEighths(total))} />
      <div className="gs-card-panel overflow-hidden">
        <table className="gs-table">
          <thead><tr><th style={{ width: 50 }}>{tt("Esc.")}</th><th>{tt("Encabezado")}</th><th>{tt("Sinopsis")}</th><th style={{ width: 110 }}>{tt("Acto")}</th><th style={{ width: 60 }}>{tt("Pág.")}</th><th style={{ width: 70 }}>{tt("Extensión")}</th><th style={{ width: 40 }} /></tr></thead>
          <tbody>
            {scenes.map((s) => (
              <tr key={s.id}>
                <td><span className="inline-flex items-center gap-2"><i className="size-2.5 rounded-full" style={{ background: colorOf(s.color) }} />{s.number}</span></td>
                <td style={{ fontFamily: "var(--font-script)" }}>{s.heading.text}</td>
                <td><textarea rows={2} aria-label={tt("Sinopsis de la escena {0}", s.number)} value={s.heading.synopsis ?? ""} onChange={(e) => patchBlock(s.id, { synopsis: e.target.value })} /></td>
                <td><select aria-label={tt("Acto")} value={s.act} onChange={(e) => patchBlock(s.id, { act: e.target.value })}>{Array.from(new Set([...ACTS, s.act])).map((a) => <option key={a}>{a}</option>)}</select></td>
                <td>{s.pageLabel}</td>
                <td>{formatEighths(s.eighths)}</td>
                <td><button type="button" className="st-tool" title={tt("Abrir en el guion")} onClick={() => onOpenScene(s.id)}><ArrowRight /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!scenes.length && <p className="st-muted p-6 text-center text-sm">{tt("Aún no hay escenas.")}</p>}
      </div>
    </div></div>
  );
}

/** Personajes y localizaciones: fichas con biografía y notas, más datos sacados del guion. */
export function ProfilesView({ kind }: { kind: "characters" | "locations" }) {
  const doc = useDoc();
  const list = useMemo(() => (kind === "characters" ? documentCharacters(doc).map((c) => ({ name: c.name, scenes: c.scenes, extra: `${c.interventions} intervenciones · ${c.words} palabras` })) : documentLocations(doc).map((l) => ({ name: l.name, scenes: l.scenes, extra: `${l.scenes.length} escenas` }))), [doc, kind]);
  const names = Array.from(new Set([...list.map((l) => l.name), ...Object.keys(doc[kind])])).sort();
  const [sel, setSel] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const cur = sel && names.includes(sel) ? sel : names[0] ?? null;
  const info = list.find((l) => l.name === cur);
  const profile: Profile = (cur && doc[kind][cur]) || { bio: "", notes: "" };
  const setProfile = (p: Partial<Profile>) => cur && updateDoc((d) => ({ ...d, [kind]: { ...d[kind], [cur]: { ...profile, ...p } } }));
  const maxWords = Math.max(1, ...documentCharacters(doc).map((c) => c.words));
  return (
    <div className="gs-view"><div className="gs-view-inner">
      <ViewHead title={kind === "characters" ? tt("Personajes") : tt("Localizaciones")} description={kind === "characters" ? tt("Se detectan solos a partir de los diálogos. Añade biografía y notas para tener la biblia del proyecto.") : tt("Se detectan a partir de los encabezados de escena.")} />
      <div className="grid gap-5 md:grid-cols-[260px_1fr]">
        <div className="gs-list">
          {names.map((n) => {
            const l = list.find((x) => x.name === n);
            const words = kind === "characters" ? documentCharacters(doc).find((c) => c.name === n)?.words ?? 0 : 0;
            return (
              <button key={n} type="button" className={`gs-row flex-col !items-stretch text-left ${n === cur ? "is-on" : ""}`} onClick={() => setSel(n)}>
                <span className="flex items-center justify-between"><strong className="font-semibold">{n}</strong><span className="st-muted text-[11px]">{l?.scenes.length ?? 0} esc.</span></span>
                {kind === "characters" && <span className="gs-bar"><i style={{ width: `${(words / maxWords) * 100}%` }} /></span>}
              </button>
            );
          })}
          {!names.length && <p className="st-muted text-xs">{tt("Todavía no hay")} {kind === "characters" ? "personajes" : "localizaciones"} {tt("en el guion.")}</p>}
        </div>
        {cur && (
          <div className="gs-card-panel gs-pane">
            <div className="flex items-start justify-between gap-3">
              <div><h2 className="text-lg font-semibold">{cur}</h2><p className="st-muted text-xs">{info?.extra ?? tt("Sin apariciones en el guion")}</p></div>
              {kind === "characters" && <button type="button" className="st-action" onClick={() => setRenaming(true)}>{tt("Renombrar en todo el guion")}</button>}
            </div>
            {kind === "characters" && <label className="gs-field">{tt("Intérprete")}<input className="st-input" value={profile.actor ?? ""} placeholder={tt("Para el reparto de la hoja de citación")} onChange={(e) => setProfile({ actor: e.target.value })} /></label>}
            <label className="gs-field">{kind === "characters" ? tt("Biografía") : tt("Descripción")}<textarea className="st-input" rows={4} value={profile.bio} onChange={(e) => setProfile({ bio: e.target.value })} /></label>
            <label className="gs-field">{tt("Notas")}<textarea className="st-input" rows={4} value={profile.notes} onChange={(e) => setProfile({ notes: e.target.value })} /></label>
            <div className="gs-field">{tt("Aparece en")}
              <div className="flex flex-wrap gap-1">{info?.scenes.map((s) => <span key={s.id} className="gs-chip" title={s.heading.text}>{tt("Esc.")} {s.number}</span>) ?? null}</div>
            </div>
          </div>
        )}
      </div>
      <PromptDialog open={renaming} title={tt("Renombrar a {0}", cur)} label={tt("Nuevo nombre")} initial={cur ?? ""} confirm="Renombrar" onClose={() => setRenaming(false)} onSubmit={(name) => {
        if (!cur) return;
        createSnapshot(`Antes de renombrar ${cur}`);
        const up = name.toUpperCase();
        updateDoc((d) => { const { [cur]: p, ...rest } = d.characters; return { ...d, blocks: renameEverywhere(d.blocks, cur, up), characters: p ? { ...rest, [up]: p } : rest }; });
        setSel(up);
      }} />
    </div></div>
  );
}

/** Estadísticas y meta diaria. */
export function StatsView() {
  const doc = useDoc();
  const scenes = useScenes();
  const chars = useMemo(() => documentCharacters(doc), [doc]);
  const words = doc.blocks.reduce((n, b) => n + (b.text.trim() ? b.text.trim().split(/\s+/).length : 0), 0);
  const dialogue = doc.blocks.filter((b) => b.type === "dialogue").reduce((n, b) => n + b.text.split(/\s+/).filter(Boolean).length, 0);
  const pages = scenes.reduce((n, s) => n + s.eighths, 0) / 8;
  const ext = scenes.filter((s) => s.intExt !== "INT").length;
  const night = scenes.filter((s) => /NOCHE/.test(s.dayNight)).length;
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(Date.now() - (13 - i) * 86400000).toISOString().slice(0, 10); return { d, p: doc.activity.find((a) => a.date === d)?.pages ?? 0 }; });
  const maxP = Math.max(doc.dailyGoal, ...days.map((d) => d.p), 1);
  const kpis: [string, string][] = [[tt("Páginas"), pages.toFixed(1)], [tt("Duración aprox."), `${Math.round(pages)} min`], [tt("Escenas"), String(scenes.length)], [tt("Palabras"), words.toLocaleString("es")], [tt("Diálogo"), `${words ? Math.round((dialogue / words) * 100) : 0} %`], [tt("Personajes"), String(chars.length)], [tt("Exteriores"), `${scenes.length ? Math.round((ext / scenes.length) * 100) : 0} %`], [tt("Noche"), `${scenes.length ? Math.round((night / scenes.length) * 100) : 0} %`]];
  return (
    <div className="gs-view"><div className="gs-view-inner">
      <ViewHead title={tt("Estadísticas")} description={tt("Datos calculados del guion actual. Una página equivale aproximadamente a un minuto en pantalla.")} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{kpis.map(([l, v]) => <div key={l} className="gs-kpi"><strong>{v}</strong><span>{l}</span></div>)}</div>
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <div className="gs-card-panel gs-pane">
          <div className="flex items-center justify-between"><h2 className="font-semibold">{tt("Páginas escritas por día")}</h2>
            <label className="flex items-center gap-2 text-xs st-muted">{tt("Meta diaria")}<input className="st-input !h-7 w-16" type="number" min={0.5} step={0.5} value={doc.dailyGoal} onChange={(e) => patchDoc({ dailyGoal: Number(e.target.value) || 1 })} /></label></div>
          <div className="flex h-40 items-end gap-1.5">
            {days.map(({ d, p }) => (
              <div key={d} className="flex flex-1 flex-col items-center gap-1" title={tt("{0}: {1} páginas", d, p)}>
                <div className="w-full rounded-t" style={{ height: `${(p / maxP) * 120}px`, background: p >= doc.dailyGoal ? "var(--brand)" : "color-mix(in oklab, var(--brand) 35%, var(--secondary))" }} />
                <span className="st-muted text-[9px]">{d.slice(8)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="gs-card-panel gs-pane">
          <h2 className="font-semibold">{tt("Reparto por palabras de diálogo")}</h2>
          <div className="flex flex-col gap-2">{chars.slice().sort((a, b) => b.words - a.words).slice(0, 10).map((c) => (
            <div key={c.name} className="grid grid-cols-[120px_1fr_60px] items-center gap-2 text-xs"><span className="truncate font-medium">{c.name}</span><span className="gs-bar"><i style={{ width: `${(c.words / Math.max(1, chars[0] ? Math.max(...chars.map((x) => x.words)) : 1)) * 100}%` }} /></span><span className="st-muted text-right">{c.words}</span></div>
          ))}</div>
        </div>
      </div>
    </div></div>
  );
}
