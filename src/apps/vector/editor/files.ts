import { del as idbDel, get as idbGet, set as idbSet } from "idb-keyval";
import { downloadAtelier, isAtelierName, parseAtelier, wrapAtelier, type AtelierFile } from "@/suite/storage/atelier";
import { putInbox, removeEntry, upsertEntry } from "@/suite/storage/registry";
import { download, exportSVGString, safeName, validateDoc } from "./io";
import { uid } from "./ops";
import { ed, useEd } from "./store";
import type { Doc } from "./types";

import { tt } from "@/suite/i18n";
/**
 * Archivos: guardar sobre el mismo archivo (File System Access, en Chrome/Edge de escritorio) y
 * documentos recientes guardados en este navegador. Donde no hay acceso a archivos (Safari, iPad)
 * «Guardar» descarga una copia y los recientes siguen funcionando.
 */
type Handle = FileSystemFileHandle;
type Win = Window & {
  showSaveFilePicker?: (o: object) => Promise<Handle>;
  showOpenFilePicker?: (o: object) => Promise<Handle[]>;
};
const W = () => window as Win;
export const canUseFiles = () => typeof window !== "undefined" && !!W().showSaveFilePicker;

export type Recent = { id: string; name: string; updated: number; thumb?: string; file?: string };
const RECENTS = "vector:recents";
const docKey = (id: string) => `vector:doc:${id}`;
const handleKey = (id: string) => `vector:handle:${id}`;
const MAX = 12;

let handle: Handle | null = null;
export const currentFileName = () => handle?.name ?? null;

/** Se llama al cargar otro documento: olvida el archivo enlazado salvo que se indique uno. */
export function linkFile(h: Handle | null) {
  handle = h;
  useEd.setState({ fileName: h?.name ?? null });
}

export function ensureDocId(d: Doc) {
  if (!d.id && !Object.isFrozen(d)) d.id = uid("doc");
  return d;
}

// Al cambiar de documento se olvida el archivo enlazado (openWithPicker/openRecent lo vuelven a enlazar).
useEd.subscribe((s, p) => { if (s.doc.id !== p.doc.id && handle) linkFile(null); });

const JSON_TYPE = { description: tt("Documento de Gaudí"), accept: { "application/json": [".json"] } };

async function writeTo(h: Handle, d: Doc) {
  const w = await h.createWritable();
  await w.write(new Blob([JSON.stringify(d)], { type: "application/json" }));
  await w.close();
}

export async function saveDoc(as = false) {
  const d = ensureDocId(ed().doc);
  if (!canUseFiles()) {
    download(new Blob([JSON.stringify(d)], { type: "application/json" }), `${safeName(d.name)}.vector.json`);
    void touchRecent(d, true);
    return ed().notify(tt("Copia descargada. Este navegador no permite guardar sobre el mismo archivo; el documento también queda en Recientes."));
  }
  try {
    if (as || !handle) {
      const h = await W().showSaveFilePicker!({ suggestedName: `${safeName(d.name)}.vector.json`, types: [JSON_TYPE] });
      linkFile(h);
      await idbSet(handleKey(d.id!), h).catch(() => undefined);
    }
    await writeTo(handle!, d);
    useEd.setState({ saveState: "saved" });
    void touchRecent(d, true);
    ed().notify(tt("Guardado en «{0}».", handle!.name));
  } catch (e) {
    if ((e as Error).name !== "AbortError") ed().notify(tt("No se pudo guardar: {0}", (e as Error).message), "error");
  }
}

/** Abre con el selector del sistema (y enlaza el archivo). Devuelve false si no está disponible. */
export async function openWithPicker(openSvg: (f: File) => Promise<void>): Promise<boolean> {
  if (!W().showOpenFilePicker) return false;
  try {
    const [h] = await W().showOpenFilePicker!({ types: [{ description: tt("Gaudí, SVG, PDF o Illustrator"), accept: { "application/json": [".json"], "application/vnd.gremio+json": [".gremio", ".atelier"], "image/svg+xml": [".svg"], "application/pdf": [".pdf", ".ai"] } }] });
    const file = await h.getFile();
    if (isAtelierName(file.name)) {
      const af = parseAtelier(await file.text());
      if (af.kind !== "vector") { await putInbox(af); window.location.assign(`/${af.kind}?inbox`); return true; }
      ed().loadDoc(vectorFromAtelier(af)); linkFile(null);
      ed().notify(tt("Abierto «{0}».", af.title));
      return true;
    }
    if (/\.(svg|pdf|ai)$/i.test(file.name)) { await openSvg(file); linkFile(null); return true; }
    const d = ensureDocId(validateDoc(JSON.parse(await file.text())));
    ed().loadDoc(d);
    linkFile(h);
    await idbSet(handleKey(d.id!), h).catch(() => undefined);
    void touchRecent(d, true);
    ed().notify(tt("Abierto «{0}». Ctrl/⌘ S guarda sobre este archivo.", file.name));
  } catch (e) {
    if ((e as Error).name !== "AbortError") ed().notify((e as Error).message || tt("No se pudo abrir el archivo."), "error");
  }
  return true;
}

/* ---------- Recientes ---------- */
export async function listRecents(): Promise<Recent[]> {
  return ((await idbGet(RECENTS)) as Recent[] | undefined) ?? [];
}

let lastThumb = 0;
/** Guarda el documento entre los recientes (la miniatura se renueva como mucho cada 15 s). */
export async function touchRecent(d: Doc, forceThumb = false) {
  ensureDocId(d);
  const list = await listRecents();
  const prev = list.find((r) => r.id === d.id);
  let thumb = prev?.thumb;
  if (forceThumb || !thumb || Date.now() - lastThumb > 15000) {
    lastThumb = Date.now();
    try {
      const ab = d.artboards.find((a) => a.id === d.activeArtboard) ?? d.artboards[0];
      const svg = await exportSVGString(d, ab, "#ffffff");
      thumb = svg.length < 400_000 ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : undefined;
    } catch { /* sin miniatura */ }
  }
  const entry: Recent = { id: d.id!, name: d.name, updated: Date.now(), thumb, file: handle?.name ?? prev?.file };
  const next = [entry, ...list.filter((r) => r.id !== d.id)];
  for (const old of next.slice(MAX)) { await idbDel(docKey(old.id)); await idbDel(handleKey(old.id)); await removeEntry("vector", old.id); }
  await idbSet(docKey(d.id!), d);
  await idbSet(RECENTS, next.slice(0, MAX));
  // Registro común de la suite (recientes del menú principal). Miniaturas pequeñas solamente.
  const now = new Date().toISOString();
  await upsertEntry({ id: d.id!, kind: "vector", title: d.name, updatedAt: now, thumb: thumb && thumb.length < 80_000 ? thumb : undefined, meta: d.artboards.length === 1 ? tt("1 mesa") : tt("{0} mesas", d.artboards.length) });
}

export async function openRecent(id: string) {
  const d = (await idbGet(docKey(id))) as Doc | undefined;
  if (!d) { await removeRecent(id); return ed().notify(tt("Ese documento ya no está disponible."), "error"); }
  ed().loadDoc(validateDoc(d));
  const h = (await idbGet(handleKey(id)).catch(() => undefined)) as Handle | undefined;
  linkFile(h ?? null);
  ed().notify(tt("Abierto «{0}».", d.name));
}

/** Cambia el nombre de un proyecto guardado (y del abierto, si es ese). */
export async function renameRecent(id: string, name: string) {
  if (ed().doc.id === id) { ed().commit(tt("Renombrar"), (d) => { d.name = name; }); return; }
  const d = (await idbGet(docKey(id))) as Doc | undefined;
  if (!d) return;
  await touchRecentQuiet({ ...d, name });
}

/** Duplica un proyecto guardado como uno nuevo con «— copia». */
export async function duplicateRecent(id: string) {
  const d = (ed().doc.id === id ? ed().doc : (await idbGet(docKey(id)))) as Doc | undefined;
  if (!d) return;
  await touchRecentQuiet({ ...structuredClone(d), id: uid("doc"), name: tt("{0} — copia", d.name) });
}

/** Guarda un documento entre los recientes sin abrirlo (renombrar, duplicar). */
async function touchRecentQuiet(d: Doc) {
  const keep = handle;
  handle = null;
  try { await touchRecent(d, true); } finally { handle = keep; }
}

export async function removeRecent(id: string) {
  await idbSet(RECENTS, (await listRecents()).filter((r) => r.id !== id));
  await idbDel(docKey(id));
  await idbDel(handleKey(id));
  await removeEntry("vector", id);
}

/* ---------- Formato común de la suite (.atelier) ---------- */

export function vectorToAtelier(d: Doc) {
  ensureDocId(d);
  const now = new Date().toISOString();
  return wrapAtelier("vector", { id: d.id!, title: d.name, createdAt: now, updatedAt: now }, d);
}

/** Abre un .atelier de Vector (lo valida como cualquier documento de Vector). */
export function vectorFromAtelier(f: AtelierFile): Doc {
  if (f.kind !== "vector") throw new Error(tt("Este archivo es de {0}: ábrelo en su app.", f.kind === "folio" ? "Pardo" : "Lope"));
  const d = validateDoc(structuredClone(f.payload));
  d.id = f.id;
  d.name = f.title || d.name;
  return d;
}

export const exportAtelier = () => downloadAtelier(vectorToAtelier(ed().doc));
