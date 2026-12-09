import { useMemo } from "react";
import { create } from "zustand";
import { get, set } from "idb-keyval";
import { docStore, type SuiteEntry } from "@/suite/storage/registry";
import type { SaveState } from "@/suite/shell/AppShell";
import { createSampleDocument } from "./sample";
import { autoVersion } from "@/suite/review/versions";
import type { BlockType, ScreenplayDocument, ScriptBlock, VersionSnapshot } from "./types";
import { blocksToText, deriveScenes, uid } from "./utils";

import { tt } from "@/suite/i18n";
/**
 * Almacén de Guion: los guiones viven en el almacén común de la suite (IndexedDB), con su
 * entrada en el registro que comparten todas las apps. Cada guion lleva id, versión y fechas
 * para poder sincronizarlo más adelante.
 */
export const guionStore = docStore<ScreenplayDocument>("guion");
// Claves de versiones anteriores (se migran una vez, sin borrarlas).
const LEGACY_INDEX = "guion:index";
const legacyKey = (id: string) => `guion:doc:${id}`;
const MIGRATED_KEY = "atelier:guion:migrated";

type IndexEntry = SuiteEntry;

type GuionState = {
  loaded: boolean;
  index: IndexEntry[];
  doc: ScreenplayDocument | null;
  save: SaveState;
  error?: string;
};

export const useGuion = create<GuionState>(() => ({ loaded: false, index: [], doc: null, save: "saved" }));
const st = () => useGuion.getState();

let timer: ReturnType<typeof setTimeout> | undefined;

export function guionEntry(doc: ScreenplayDocument): Omit<SuiteEntry, "id" | "kind"> {
  const text = doc.blocks.filter((b) => !["section", "note", "synopsis", "pageBreak"].includes(b.type)).slice(0, 14).map((b) => b.type === "sceneHeading" || b.type === "character" ? b.text.toUpperCase() : b.text).join("\n");
  const scenes = doc.blocks.filter((b) => b.type === "sceneHeading").length;
  return { title: doc.title, createdAt: doc.createdAt, updatedAt: doc.updatedAt, preview: text.slice(0, 400), meta: `${scenes} ${scenes === 1 ? tt("escena") : tt("escenas")}` };
}
const summary = (doc: ScreenplayDocument): IndexEntry => ({ ...guionEntry(doc), id: doc.id, kind: "guion" });
const put = (doc: ScreenplayDocument) => guionStore.put(doc, guionEntry(doc));
const withEntry = (doc: ScreenplayDocument) => [summary(doc), ...st().index.filter((e) => e.id !== doc.id)];

async function writeNow(doc: ScreenplayDocument) {
  try {
    await put(doc);
    useGuion.setState({ index: withEntry(doc) });
    if (st().doc?.id === doc.id && st().doc?.version === doc.version) useGuion.setState({ save: "saved", error: undefined });
  } catch (e) {
    useGuion.setState({ save: "error", error: e instanceof Error ? e.message : "No se pudo guardar" });
  }
}

function schedule() {
  useGuion.setState({ save: "saving" });
  clearTimeout(timer);
  timer = setTimeout(() => { const d = st().doc; if (d) void writeNow(d); }, 500);
}

/** Guarda en el acto lo pendiente (al ocultar o cerrar la página). */
export function flush() {
  if (!timer) return;
  clearTimeout(timer); timer = undefined;
  const d = st().doc; if (d) void writeNow(d);
}

/** Pasa al almacén común los guiones de versiones anteriores, o crea el de ejemplo. */
async function migrate() {
  if (await get(MIGRATED_KEY)) return;
  const legacy = ((await get(LEGACY_INDEX)) as { id: string }[] | undefined) ?? [];
  for (const e of legacy) {
    const d = normalize((await get(legacyKey(e.id))) as ScreenplayDocument | undefined);
    if (d && !(await guionStore.exists(d.id))) await put(d);
  }
  if (!legacy.length && !(await guionStore.list()).length) {
    const sample = createSampleDocument();
    sample.id = uid("guion");
    await put(sample);
  }
  await set(MIGRATED_KEY, new Date().toISOString());
}

/** Carga la biblioteca. `wanted` abre un guion concreto (p. ej. desde el menú principal). */
export async function loadLibrary(wanted?: string | null) {
  try {
    await migrate();
    const index = await guionStore.list();
    const lastId = wanted ?? localStorage.getItem("guion:active");
    const id = index.find((e) => e.id === lastId)?.id ?? index[0]?.id;
    const doc = id ? normalize(await guionStore.get(id)) : null;
    const auto = doc && withAutoVersion(doc);
    useGuion.setState({ index, doc: auto ?? doc, loaded: true });
    if (auto) schedule();
  } catch (e) {
    useGuion.setState({ loaded: true, save: "error", error: e instanceof Error ? e.message : "No se pudo abrir el almacenamiento" });
  }
}

/** Completa los campos que falten en guiones guardados con versiones anteriores. */
function normalize(doc: ScreenplayDocument | undefined | null): ScreenplayDocument | null {
  if (!doc?.blocks) return null;
  const base = blankDocument();
  return { ...base, ...doc, id: doc.id, blocks: doc.blocks.length ? doc.blocks : base.blocks };
}

export async function openDoc(id: string) {
  flush();
  const doc = normalize(await guionStore.get(id));
  if (!doc) return;
  localStorage.setItem("guion:active", id);
  const auto = withAutoVersion(doc);
  useGuion.setState({ doc: auto ?? doc, save: "saved" });
  if (auto) schedule();
}

/** Versión automática al abrir (si la última tiene más de media hora y el texto cambió). */
function withAutoVersion(doc: ScreenplayDocument): ScreenplayDocument | null {
  const history = autoVersion<VersionSnapshot>(doc.history, () => ({ id: uid("version"), name: "Al abrir", date: new Date().toISOString(), auto: true, blocks: structuredClone(doc.blocks) }), (v) => blocksToText(v.blocks), blocksToText(doc.blocks));
  return history ? { ...doc, history } : null;
}

export function blankDocument(title = "Guion sin título", format: ScreenplayDocument["format"] = "film"): ScreenplayDocument {
  const now = new Date().toISOString();
  const first: ScriptBlock[] = format === "theatre"
    ? [{ id: uid("b"), type: "section", text: "ACTO I" }, { id: uid("b"), type: "sceneHeading", text: "ESCENA 1" }, { id: uid("b"), type: "action", text: "" }]
    : format === "comic"
    ? [{ id: uid("b"), type: "sceneHeading", text: "PÁGINA 1" }, { id: uid("b"), type: "panel", text: "VIÑETA 1" }, { id: uid("b"), type: "action", text: "" }]
    : [{ id: uid("b"), type: "sceneHeading", text: "INT. " }, { id: uid("b"), type: "action", text: "" }];
  return {
    id: uid("guion"), createdAt: now, updatedAt: now, version: 1, title, author: "", format,
    blocks: first, ideas: [], characters: {}, locations: {},
    revisions: [{ id: "white", name: "Blanca", color: "#e8e6df", date: now.slice(0, 10), baseline: structuredClone(first), originalPageCount: 1 }],
    activeRevisionId: "white", pagesLocked: false, sceneNumbersLocked: false, history: [], breakdown: [], shots: [], storyboards: {}, days: [], avRows: [], dailyGoal: 2, activity: [],
  };
}

/** Plantillas de televisión: drama de una hora (teaser y cuatro actos) y comedia multicámara (dos actos). */
export function tvDocument(kind: "hour" | "multicam"): ScreenplayDocument {
  const multicam = kind === "multicam";
  const doc = blankDocument(multicam ? "Episodio sin título" : "Episodio sin título", multicam ? "multicam" : "film");
  const b = (type: ScriptBlock["type"], text: string): ScriptBlock => ({ id: uid("b"), type, text });
  const acts = multicam ? ["ACTO UNO", "ACTO DOS"] : ["TEASER", "ACTO UNO", "ACTO DOS", "ACTO TRES", "ACTO CUATRO"];
  const blocks: ScriptBlock[] = [];
  acts.forEach((act, i) => {
    if (i > 0) blocks.push(b("pageBreak", ""));
    blocks.push(b("section", act), b("sceneHeading", multicam ? `ESCENA ${String.fromCharCode(65 + i)}` : "INT. "), b("action", ""));
    blocks.push(b("transition", i === acts.length - 1 ? "FIN DEL EPISODIO" : `FIN DEL ${act}`));
  });
  doc.blocks = blocks;
  doc.revisions[0].baseline = structuredClone(blocks);
  return doc;
}

export async function createDoc(kind?: string) {
  flush();
  const doc = kind === "sample" ? { ...createSampleDocument(), id: uid("guion") }
    : kind === "theatre" ? blankDocument("Obra sin título", "theatre")
    : kind === "audio" ? blankDocument("Pieza de audio sin título", "audio")
    : kind === "comic" ? blankDocument("Cómic sin título", "comic")
    : kind === "tv-hour" ? tvDocument("hour")
    : kind === "multicam" ? tvDocument("multicam")
    : blankDocument();
  await put(doc);
  localStorage.setItem("guion:active", doc.id);
  useGuion.setState({ index: withEntry(doc), doc, save: "saved" });
  return doc;
}

export async function addImportedDoc(doc: ScreenplayDocument) {
  flush();
  if (await guionStore.exists(doc.id)) doc = { ...doc, id: uid("guion") };
  await put(doc);
  localStorage.setItem("guion:active", doc.id);
  useGuion.setState({ index: withEntry(doc), doc, save: "saved" });
}

export async function duplicateDoc(id: string) {
  const src = normalize(await guionStore.get(id));
  if (!src) return;
  const now = new Date().toISOString();
  const copy = { ...structuredClone(src), id: uid("guion"), title: tt("{0} — copia", src.title), createdAt: now, updatedAt: now, version: 1 };
  await put(copy);
  useGuion.setState({ index: withEntry(copy) });
}

export async function renameDoc(id: string, title: string) {
  if (st().doc?.id === id) return patchDoc({ title });
  const d = await guionStore.get(id);
  if (!d) return;
  const next = { ...d, title, updatedAt: new Date().toISOString() };
  await put(next);
  useGuion.setState({ index: withEntry(next) });
}

export async function deleteDoc(id: string) {
  await guionStore.remove(id);
  const index = st().index.filter((e) => e.id !== id);
  useGuion.setState({ index, doc: st().doc?.id === id ? null : st().doc });
}

/** Cambia el guion abierto. La receta recibe el estado actual y devuelve el nuevo. */
export function updateDoc(recipe: (d: ScreenplayDocument) => ScreenplayDocument) {
  const cur = st().doc;
  if (!cur) return;
  const next = recipe(cur);
  if (next === cur) return;
  useGuion.setState({ doc: { ...next, updatedAt: new Date().toISOString(), version: cur.version + 1 } });
  schedule();
}
export const patchDoc = (patch: Partial<ScreenplayDocument>) => updateDoc((d) => ({ ...d, ...patch }));

export function patchBlock(id: string, patch: Partial<ScriptBlock>) {
  updateDoc((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) }));
}

export function createSnapshot(name: string, auto = false) {
  updateDoc((d) => ({ ...d, history: [...d.history, { id: uid("version"), name, date: new Date().toISOString(), ...(auto ? { auto } : {}), blocks: structuredClone(d.blocks) }] }));
}

/** Anota en la actividad diaria las páginas escritas hoy (para la meta diaria). */
export function recordActivity(pages: number) {
  const today = new Date().toISOString().slice(0, 10);
  updateDoc((d) => {
    const prev = d.activity.find((a) => a.date === today);
    if (prev && Math.abs(prev.pages - pages) < 0.05) return d;
    return { ...d, activity: [...d.activity.filter((a) => a.date !== today), { date: today, pages: Math.round(pages * 10) / 10 }].slice(-60) };
  });
}

export const useDoc = () => useGuion((s) => s.doc)!;
export function useScenes() {
  const doc = useDoc();
  return useMemo(() => deriveScenes(doc), [doc]);
}

export const SCRIPT_ELEMENTS: { type: BlockType; label: string; key?: string }[] = [
  { type: "sceneHeading", label: tt("Encabezado"), key: "1" },
  { type: "action", label: tt("Acción"), key: "2" },
  { type: "character", label: tt("Personaje"), key: "3" },
  { type: "parenthetical", label: tt("Acotación"), key: "4" },
  { type: "dialogue", label: tt("Diálogo"), key: "5" },
  { type: "transition", label: tt("Transición"), key: "6" },
  { type: "shot", label: tt("Plano"), key: "7" },
  { type: "centered", label: tt("Centrado") },
  { type: "lyrics", label: tt("Letra de canción") },
  { type: "sound", label: tt("Sonido") },
  { type: "music", label: tt("Música") },
  { type: "panel", label: tt("Viñeta") },
  { type: "caption", label: tt("Cartela") },
  { type: "sfx", label: tt("Onomatopeya") },
  { type: "section", label: tt("Acto / sección"), key: "8" },
  { type: "synopsis", label: tt("Sinopsis") },
  { type: "note", label: tt("Nota"), key: "9" },
  { type: "pageBreak", label: tt("Salto de página") },
];
export const elementLabel = (t: BlockType) => SCRIPT_ELEMENTS.find((e) => e.type === t)?.label ?? t;
