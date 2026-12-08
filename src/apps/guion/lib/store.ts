import { useMemo } from "react";
import { create } from "zustand";
import { del, get, set } from "idb-keyval";
import type { SaveState } from "@/suite/shell/AppShell";
import { createSampleDocument } from "./sample";
import type { BlockType, ScreenplayDocument, ScriptBlock } from "./types";
import { deriveScenes, uid } from "./utils";

/**
 * Almacén de Guion: varios guiones guardados en IndexedDB de este navegador (un registro por
 * guion más un índice). Cada guion lleva id, versión y fechas para poder sincronizarlo más adelante.
 */
const INDEX_KEY = "guion:index";
const docKey = (id: string) => `guion:doc:${id}`;

type IndexEntry = { id: string; title: string; updatedAt: string; pages?: number; preview?: string };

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

function summary(doc: ScreenplayDocument): IndexEntry {
  const text = doc.blocks.filter((b) => !["section", "note", "synopsis", "pageBreak"].includes(b.type)).slice(0, 14).map((b) => b.type === "sceneHeading" || b.type === "character" ? b.text.toUpperCase() : b.text).join("\n");
  return { id: doc.id, title: doc.title, updatedAt: doc.updatedAt, preview: text.slice(0, 400) };
}

async function writeNow(doc: ScreenplayDocument) {
  try {
    await set(docKey(doc.id), doc);
    const index = st().index.map((e) => (e.id === doc.id ? summary(doc) : e));
    useGuion.setState({ index });
    await set(INDEX_KEY, index);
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

export async function loadLibrary() {
  try {
    let index = ((await get(INDEX_KEY)) as IndexEntry[] | undefined) ?? null;
    if (!index) {
      const sample = createSampleDocument();
      sample.id = uid("guion");
      await set(docKey(sample.id), sample);
      index = [summary(sample)];
      await set(INDEX_KEY, index);
    }
    const lastId = localStorage.getItem("guion:active");
    const id = index.find((e) => e.id === lastId)?.id ?? index[0]?.id;
    const doc = id ? normalize((await get(docKey(id))) as ScreenplayDocument | undefined) : null;
    useGuion.setState({ index, doc, loaded: true });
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
  const doc = normalize((await get(docKey(id))) as ScreenplayDocument | undefined);
  if (!doc) return;
  localStorage.setItem("guion:active", id);
  useGuion.setState({ doc, save: "saved" });
}

export function blankDocument(title = "Guion sin título", format: ScreenplayDocument["format"] = "film"): ScreenplayDocument {
  const now = new Date().toISOString();
  const first: ScriptBlock[] = format === "theatre"
    ? [{ id: uid("b"), type: "section", text: "ACTO I" }, { id: uid("b"), type: "sceneHeading", text: "ESCENA 1" }, { id: uid("b"), type: "action", text: "" }]
    : [{ id: uid("b"), type: "sceneHeading", text: "INT. " }, { id: uid("b"), type: "action", text: "" }];
  return {
    id: uid("guion"), createdAt: now, updatedAt: now, version: 1, title, author: "", format,
    blocks: first, ideas: [], characters: {}, locations: {},
    revisions: [{ id: "white", name: "Blanca", color: "#e8e6df", date: now.slice(0, 10), baseline: structuredClone(first), originalPageCount: 1 }],
    activeRevisionId: "white", pagesLocked: false, sceneNumbersLocked: false, history: [], breakdown: [], shots: [], storyboards: {}, days: [], avRows: [], dailyGoal: 2, activity: [],
  };
}

export async function createDoc(kind?: string) {
  flush();
  const doc = kind === "sample" ? { ...createSampleDocument(), id: uid("guion") }
    : kind === "theatre" ? blankDocument("Obra sin título", "theatre")
    : kind === "audio" ? blankDocument("Pieza de audio sin título", "audio")
    : blankDocument();
  await set(docKey(doc.id), doc);
  const index = [...st().index, summary(doc)];
  await set(INDEX_KEY, index);
  localStorage.setItem("guion:active", doc.id);
  useGuion.setState({ index, doc, save: "saved" });
  return doc;
}

export async function addImportedDoc(doc: ScreenplayDocument) {
  flush();
  await set(docKey(doc.id), doc);
  const index = [...st().index, summary(doc)];
  await set(INDEX_KEY, index);
  localStorage.setItem("guion:active", doc.id);
  useGuion.setState({ index, doc, save: "saved" });
}

export async function duplicateDoc(id: string) {
  const src = normalize((await get(docKey(id))) as ScreenplayDocument | undefined);
  if (!src) return;
  const now = new Date().toISOString();
  const copy = { ...structuredClone(src), id: uid("guion"), title: `${src.title} — copia`, createdAt: now, updatedAt: now, version: 1 };
  await set(docKey(copy.id), copy);
  const index = [...st().index, summary(copy)];
  await set(INDEX_KEY, index);
  useGuion.setState({ index });
}

export async function renameDoc(id: string, title: string) {
  if (st().doc?.id === id) return patchDoc({ title });
  const d = (await get(docKey(id))) as ScreenplayDocument | undefined;
  if (!d) return;
  const next = { ...d, title, updatedAt: new Date().toISOString() };
  await set(docKey(id), next);
  const index = st().index.map((e) => (e.id === id ? summary(next) : e));
  await set(INDEX_KEY, index);
  useGuion.setState({ index });
}

export async function deleteDoc(id: string) {
  await del(docKey(id));
  const index = st().index.filter((e) => e.id !== id);
  await set(INDEX_KEY, index);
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

export function createSnapshot(name: string) {
  updateDoc((d) => ({ ...d, history: [...d.history, { id: uid("version"), name, date: new Date().toISOString(), blocks: structuredClone(d.blocks) }] }));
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
  { type: "sceneHeading", label: "Encabezado", key: "1" },
  { type: "action", label: "Acción", key: "2" },
  { type: "character", label: "Personaje", key: "3" },
  { type: "parenthetical", label: "Acotación", key: "4" },
  { type: "dialogue", label: "Diálogo", key: "5" },
  { type: "transition", label: "Transición", key: "6" },
  { type: "shot", label: "Plano", key: "7" },
  { type: "centered", label: "Centrado" },
  { type: "lyrics", label: "Letra de canción" },
  { type: "sound", label: "Sonido" },
  { type: "music", label: "Música" },
  { type: "section", label: "Acto / sección", key: "8" },
  { type: "synopsis", label: "Sinopsis" },
  { type: "note", label: "Nota", key: "9" },
  { type: "pageBreak", label: "Salto de página" },
];
export const elementLabel = (t: BlockType) => SCRIPT_ELEMENTS.find((e) => e.type === t)?.label ?? t;
