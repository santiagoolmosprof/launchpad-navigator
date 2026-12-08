import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { History, Lock, Pause, Play, Plus, RotateCcw, Search, Square, Unlock } from "lucide-react";
import { SidePanel } from "@/suite/shell/AppShell";
import { ScriptEditor } from "../editor/ScriptEditor";
import { readBlocks } from "../editor/schema";
import { exportScreenplayPDF } from "../lib/io";
import { revisionChangedIds } from "../lib/paginate";
import { createSnapshot, patchBlock, patchDoc, updateDoc, useDoc, useScenes } from "../lib/store";
import type { Scene, ScreenplayDocument } from "../lib/types";
import { blocksToText, cleanCharacterName, diffText, REVISION_ROUNDS } from "../lib/utils";
import { ColorPicker, colorOf, PromptDialog } from "../ui";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export function jumpToBlock(editor: Editor | null, id: string) {
  if (!editor) return;
  let target = -1;
  editor.state.doc.forEach((n, pos) => { if (target < 0 && n.attrs.id === id) target = pos; });
  if (target < 0) return;
  editor.chain().focus().setTextSelection(target + 1).run();
  (editor.view.nodeDOM(target) as HTMLElement | null)?.scrollIntoView({ block: "center", behavior: "smooth" });
}

export type WriteUI = { navigator: boolean; inspector: boolean; sceneNumbers: boolean; zoom: number; tab: InspectorTab };
export type InspectorTab = "scene" | "revision" | "versions" | "voice";

export function WriteView({ ui, setUI, editor, setEditor, onPages }: { ui: WriteUI; setUI: (p: Partial<WriteUI>) => void; editor: Editor | null; setEditor: (e: Editor | null) => void; onPages: (n: number) => void }) {
  const doc = useDoc();
  const scenes = useScenes();
  const [current, setCurrent] = useState<string | null>(null);

  // Escena en la que está el cursor.
  useEffect(() => {
    if (!editor) return;
    const upd = () => {
      const pos = editor.state.selection.from;
      let id: string | null = null;
      editor.state.doc.forEach((n, p) => { if (p < pos && n.attrs.el === "sceneHeading") id = n.attrs.id as string; });
      setCurrent(id);
    };
    upd();
    editor.on("selectionUpdate", upd);
    return () => { editor.off("selectionUpdate", upd); };
  }, [editor]);

  const scene = scenes.find((s) => s.id === current) ?? null;
  return (
    <div className="st-body">
      {ui.navigator && <Navigator scenes={scenes} current={current} onPick={(id) => jumpToBlock(editor, id)} />}
      <main className="st-stage gs-stage" aria-label="Guion">
        <ScriptEditor doc={doc} zoom={ui.zoom} sceneNumbers={ui.sceneNumbers} onEditor={setEditor} onPages={onPages} />
      </main>
      {ui.inspector && (
        <SidePanel side="right">
          <div className="gs-tabs" role="tablist">
            {([["scene", "Escena"], ["revision", "Revisión"], ["versions", "Versiones"], ["voice", "Voz"]] as const).map(([id, l]) => (
              <button key={id} type="button" role="tab" aria-selected={ui.tab === id} className={`gs-tab ${ui.tab === id ? "is-on" : ""}`} onClick={() => setUI({ tab: id })}>{l}</button>
            ))}
          </div>
          {ui.tab === "scene" && <ScenePane scene={scene} />}
          {ui.tab === "revision" && <RevisionPane doc={doc} />}
          {ui.tab === "versions" && <VersionsPane doc={doc} />}
          {ui.tab === "voice" && <VoicePane doc={doc} editor={editor} />}
        </SidePanel>
      )}
    </div>
  );
}

function Navigator({ scenes, current, onPick }: { scenes: Scene[]; current: string | null; onPick: (id: string) => void }) {
  const [q, setQ] = useState("");
  const list = scenes.filter((s) => !q || `${s.heading.text} ${s.synopsis} ${s.characters.join(" ")}`.toLowerCase().includes(q.toLowerCase()));
  let lastAct = "";
  return (
    <SidePanel title={`Escenas · ${scenes.length}`}>
      <label className="st-search gs-nav-search"><Search size={13} /><input placeholder="Buscar escena o personaje" aria-label="Buscar escena" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="gs-scene-list">
        {list.map((s) => {
          const act = s.act !== lastAct ? (lastAct = s.act) : null;
          return (
            <div key={s.id}>
              {act && <div className="gs-act">{act}</div>}
              <button type="button" className={`gs-scene-item ${current === s.id ? "is-on" : ""}`} style={{ borderLeftColor: colorOf(s.color) }} onClick={() => onPick(s.id)}>
                <span className="n">{s.number}</span>
                <span className="h"><b>{s.heading.omitted ? "OMITIDA" : s.heading.text || "Escena sin encabezado"}</b>{s.heading.synopsis && <span className="s">{s.heading.synopsis}</span>}</span>
                <span className="p">{s.pageLabel}</span>
              </button>
            </div>
          );
        })}
        {!list.length && <p className="st-muted px-3 py-4 text-xs">{scenes.length ? "Ninguna escena coincide." : "Escribe un encabezado (INT. o EXT.) para crear la primera escena."}</p>}
      </div>
    </SidePanel>
  );
}

function ScenePane({ scene }: { scene: Scene | null }) {
  if (!scene) return <div className="gs-pane st-muted text-xs">Coloca el cursor dentro de una escena para ver y editar su sinopsis, acto y color.</div>;
  const h = scene.heading;
  return (
    <div className="gs-pane">
      <div>
        <div className="st-section-title">Escena {scene.number}</div>
        <div className="mt-1 font-semibold" style={{ fontFamily: "var(--font-script)" }}>{h.text}</div>
        <div className="st-muted mt-1 text-xs">Página {scene.pageLabel} · {scene.duration} · {scene.intExt} · {scene.dayNight}</div>
      </div>
      <label className="gs-field">Sinopsis<textarea className="st-input" rows={4} value={h.synopsis ?? ""} placeholder="De qué trata la escena" onChange={(e) => patchBlock(h.id, { synopsis: e.target.value })} /></label>
      <label className="gs-field">Acto
        <select className="st-select" value={scene.act} onChange={(e) => patchBlock(h.id, { act: e.target.value })}>
          {["ACTO I", "ACTO II", "ACTO III", "ACTO IV", "ACTO V"].map((a) => <option key={a}>{a}</option>)}
        </select>
      </label>
      <div className="gs-field">Color de la tarjeta<ColorPicker value={scene.color} onChange={(c) => patchBlock(h.id, { color: c })} /></div>
      <div className="gs-field">Personajes
        <div className="flex flex-wrap gap-1">{scene.characters.length ? scene.characters.map((c) => <span key={c} className="gs-chip">{c}</span>) : <span className="st-muted text-xs font-normal">Sin diálogos</span>}</div>
      </div>
    </div>
  );
}

function RevisionPane({ doc }: { doc: ScreenplayDocument }) {
  const changed = useMemo(() => revisionChangedIds(doc), [doc]);
  const active = doc.revisions.find((r) => r.id === doc.activeRevisionId);
  const next = REVISION_ROUNDS[doc.revisions.length % REVISION_ROUNDS.length];
  const newRound = () => updateDoc((d) => {
    const id = `rev-${Date.now().toString(36)}`;
    return { ...d, revisions: [...d.revisions, { id, name: next.name, color: next.color, date: new Date().toISOString().slice(0, 10), baseline: structuredClone(d.blocks), originalPageCount: 0 }], activeRevisionId: id, blocks: d.blocks.map(({ changed: _c, revision: _r, ...b }) => b) };
  });
  return (
    <div className="gs-pane">
      <p className="st-muted text-xs leading-relaxed">Cada ronda de revisión toma como referencia el guion tal como estaba al empezarla. Los cambios desde entonces se marcan con un asterisco en el margen.</p>
      <div className="gs-list">
        {doc.revisions.map((r) => (
          <button key={r.id} type="button" className={`gs-row ${r.id === doc.activeRevisionId ? "is-on" : ""}`} onClick={() => patchDoc({ activeRevisionId: r.id })}>
            <span className="size-3 rounded-full border" style={{ background: r.color }} />
            <span className="flex-1 text-left font-medium">Revisión {r.name}</span>
            <span className="st-muted text-[11px]">{r.date}</span>
          </button>
        ))}
      </div>
      <button type="button" className="st-action" onClick={newRound}><Plus /> Nueva ronda ({next.name})</button>
      <div className="gs-kpi"><strong>{changed.size}</strong><span>bloques cambiados en la revisión {active?.name.toLowerCase() ?? ""}</span></div>
      <div className="flex flex-col gap-2">
        <button type="button" className="st-action" onClick={() => patchDoc(doc.pagesLocked ? { pagesLocked: false } : { pagesLocked: true, lockedPageBaseline: structuredClone(doc.blocks) })}>{doc.pagesLocked ? <Unlock /> : <Lock />} {doc.pagesLocked ? "Desbloquear páginas" : "Bloquear páginas (12A, 12B…)"}</button>
        <button type="button" className="st-action" onClick={() => patchDoc(doc.sceneNumbersLocked ? { sceneNumbersLocked: false } : { sceneNumbersLocked: true, lockedSceneBaseline: structuredClone(doc.blocks) })}>{doc.sceneNumbersLocked ? <Unlock /> : <Lock />} {doc.sceneNumbersLocked ? "Desbloquear numeración" : "Bloquear numeración de escenas"}</button>
        <button type="button" className="st-action" disabled={!changed.size} onClick={() => void exportScreenplayPDF(doc, { changedOnly: true })}>Exportar páginas cambiadas (PDF)</button>
      </div>
    </div>
  );
}

function VersionsPane({ doc }: { doc: ScreenplayDocument }) {
  const [naming, setNaming] = useState(false);
  const [compare, setCompare] = useState<string | null>(null);
  const v = doc.history.find((h) => h.id === compare);
  const diff = useMemo(() => (v ? diffText(blocksToText(v.blocks), blocksToText(doc.blocks)) : []), [v, doc.blocks]);
  return (
    <div className="gs-pane">
      <button type="button" className="st-action is-primary" onClick={() => setNaming(true)}><History /> Guardar versión</button>
      <div className="gs-list">
        {[...doc.history].reverse().map((h) => (
          <div key={h.id} className="gs-row flex-col !items-stretch">
            <div className="flex items-center gap-2"><strong className="flex-1 font-medium">{h.name}</strong><span className="st-muted text-[11px]">{new Date(h.date).toLocaleDateString("es")}</span></div>
            <div className="flex gap-1">
              <button type="button" className="st-tool" onClick={() => setCompare(h.id)}>Comparar</button>
              <button type="button" className="st-tool" onClick={() => { createSnapshot("Antes de restaurar"); updateDoc((d) => ({ ...d, blocks: structuredClone(h.blocks) })); }}><RotateCcw /> Restaurar</button>
            </div>
          </div>
        ))}
        {!doc.history.length && <p className="st-muted text-xs">Guarda versiones para comparar borradores o volver a uno anterior.</p>}
      </div>
      <PromptDialog open={naming} title="Guardar versión" label="Nombre" initial={`Borrador ${doc.history.length + 1}`} confirm="Guardar" onClose={() => setNaming(false)} onSubmit={createSnapshot} />
      <Dialog open={!!v} onOpenChange={(o) => !o && setCompare(null)}>
        <DialogContent className="st-dialog max-h-[85vh] max-w-3xl overflow-auto">
          <DialogTitle>«{v?.name}» frente al guion actual</DialogTitle>
          <div className="gs-diff mt-2">{diff.filter((d, i, a) => d.type !== "same" || a[i - 1]?.type !== "same" || a[i + 1]?.type !== "same").map((d, i) => <div key={i} className={d.type}>{d.type === "added" ? "+ " : d.type === "removed" ? "− " : "  "}{d.text}</div>)}</div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type Segment = { blockId: string; speaker: string; text: string };

function VoicePane({ doc, editor }: { doc: ScreenplayDocument; editor: Editor | null }) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [narrator, setNarrator] = useState("");
  const [idx, setIdx] = useState(-1);
  const [state, setState] = useState<"stopped" | "playing" | "paused">("stopped");
  const cur = useRef(-1);
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const segments = useMemo(() => {
    const out: Segment[] = [];
    let speaker = "NARRADOR";
    for (const b of doc.blocks) {
      if (b.type === "character") speaker = cleanCharacterName(b.text);
      else if ((b.type === "action" || b.type === "sceneHeading") && b.text) out.push({ blockId: b.id, speaker: "NARRADOR", text: b.text });
      else if (b.type === "dialogue" && b.text) out.push({ blockId: b.id, speaker, text: b.text });
      else if ((b.type === "sound" || b.type === "music") && b.text) out.push({ blockId: b.id, speaker: "NARRADOR", text: b.text });
    }
    return out;
  }, [doc.blocks]);
  useEffect(() => {
    if (!supported) return;
    const load = () => { const v = speechSynthesis.getVoices(); setVoices(v); setNarrator((n) => n || v.find((x) => x.lang.startsWith("es"))?.voiceURI || ""); };
    load();
    speechSynthesis.addEventListener("voiceschanged", load);
    return () => { speechSynthesis.removeEventListener("voiceschanged", load); speechSynthesis.cancel(); };
  }, [supported]);
  const speak = useCallback((i: number) => {
    const s = segments[i];
    if (!s) { setState("stopped"); setIdx(-1); cur.current = -1; return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(s.text);
    const uri = s.speaker === "NARRADOR" ? narrator : doc.characters[s.speaker]?.voice;
    const voice = voices.find((x) => x.voiceURI === uri) ?? voices.find((x) => x.lang.startsWith("es"));
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = "es-ES";
    u.pitch = s.speaker === "NARRADOR" ? 0.9 : 1;
    u.onend = () => { if (cur.current === i) speak(i + 1); };
    cur.current = i; setIdx(i); setState("playing");
    speechSynthesis.speak(u);
    jumpToBlock(editor, s.blockId);
  }, [segments, narrator, voices, doc.characters, editor]);
  const stop = () => { speechSynthesis.cancel(); cur.current = -1; setIdx(-1); setState("stopped"); };
  const speakers = [...new Set(segments.map((s) => s.speaker).filter((s) => s !== "NARRADOR"))];
  if (!supported) return <div className="gs-pane st-muted text-xs">Este navegador no ofrece síntesis de voz.</div>;
  const voiceSelect = (value: string, onChange: (v: string) => void, label: string) => (
    <label className="gs-field" key={label}>{label}
      <select className="st-select" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Voz en español por defecto</option>
        {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} · {v.lang}</option>)}
      </select>
    </label>
  );
  return (
    <div className="gs-pane">
      <p className="st-muted text-xs leading-relaxed">Escucha el guion con una voz para el narrador y otra para cada personaje. Empieza desde la línea del cursor.</p>
      <div className="flex items-center gap-2">
        <button type="button" className="st-action is-primary" onClick={() => {
          if (state === "playing") { speechSynthesis.pause(); setState("paused"); return; }
          if (state === "paused") { speechSynthesis.resume(); setState("playing"); return; }
          let start = 0;
          if (editor) { const pos = editor.state.selection.from; const ids = readBlocks(editor.state.doc).filter((b) => b.pos <= pos).map((b) => b.id); const k = segments.findIndex((s) => s.blockId === ids.at(-1)); start = k >= 0 ? k : 0; }
          speak(start);
        }}>{state === "playing" ? <><Pause /> Pausa</> : <><Play /> {state === "paused" ? "Seguir" : "Escuchar"}</>}</button>
        <button type="button" className="st-action" onClick={stop} disabled={state === "stopped"}><Square /> Parar</button>
      </div>
      <span className="st-muted text-[11px]">{idx >= 0 ? `Línea ${idx + 1} de ${segments.length}` : `${segments.length} líneas`}</span>
      {voiceSelect(narrator, setNarrator, "Narrador")}
      {speakers.map((name) => voiceSelect(doc.characters[name]?.voice ?? "", (v) => updateDoc((d) => ({ ...d, characters: { ...d.characters, [name]: { bio: "", notes: "", ...d.characters[name], voice: v } } })), name))}
    </div>
  );
}
