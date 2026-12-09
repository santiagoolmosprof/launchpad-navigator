import { del, get, set, update } from "idb-keyval";
import type { AtelierFile, AtelierKind } from "./atelier";

/**
 * Capa de almacenamiento común de la suite, sobre IndexedDB de este navegador.
 *
 * - Registro: un índice único (`atelier:registry`) con una entrada por documento de cualquier
 *   app. Es lo que leen la biblioteca, los recientes del menú principal y la búsqueda.
 * - Documentos: cada app guarda su contenido en `atelier:<kind>:<id>` mediante `docStore`.
 * - Bandeja: un archivo .atelier que una app entrega a otra (abrir desde el menú principal,
 *   «Enviar a Folio»…). La app de destino lo recoge al arrancar.
 */
export type SuiteEntry = {
  id: string;
  kind: AtelierKind;
  title: string;
  updatedAt: string;
  createdAt?: string;
  preview?: string;
  /** Miniatura (data URL), si la app la genera. */
  thumb?: string;
  /** Dato breve que la biblioteca muestra junto a la fecha (p. ej. «12 páginas»). */
  meta?: string;
};

const REGISTRY = "atelier:registry";
const INBOX = "atelier:inbox";
export const docKey = (kind: AtelierKind, id: string) => `atelier:${kind}:${id}`;

const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("atelier") : null;
const listeners = new Set<() => void>();
const notify = () => { listeners.forEach((f) => f()); channel?.postMessage("registry"); };
channel?.addEventListener("message", () => listeners.forEach((f) => f()));

/** Avisa cuando cambia el registro (en esta pestaña o en otra). */
export function onRegistryChange(f: () => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

const byDate = (a: SuiteEntry, b: SuiteEntry) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt);

export async function listEntries(kind?: AtelierKind): Promise<SuiteEntry[]> {
  const all = ((await get(REGISTRY)) as SuiteEntry[] | undefined) ?? [];
  return (kind ? all.filter((e) => e.kind === kind) : all).sort(byDate);
}

export async function upsertEntry(entry: SuiteEntry) {
  await update(REGISTRY, (prev: SuiteEntry[] | undefined) => {
    const list = (prev ?? []).filter((e) => !(e.kind === entry.kind && e.id === entry.id));
    return [entry, ...list];
  });
  notify();
}

export async function removeEntry(kind: AtelierKind, id: string) {
  await update(REGISTRY, (prev: SuiteEntry[] | undefined) => (prev ?? []).filter((e) => !(e.kind === kind && e.id === id)));
  notify();
}

/** Almacén de documentos de una app: contenido en su clave y entrada en el registro común. */
export function docStore<T extends { id: string }>(kind: AtelierKind) {
  return {
    kind,
    list: () => listEntries(kind),
    get: async (id: string) => ((await get(docKey(kind, id))) as T | undefined) ?? null,
    exists: async (id: string) => (await get(docKey(kind, id))) !== undefined,
    async put(doc: T, entry: Omit<SuiteEntry, "id" | "kind">) {
      await set(docKey(kind, doc.id), doc);
      await upsertEntry({ ...entry, id: doc.id, kind });
    },
    async remove(id: string) {
      await del(docKey(kind, id));
      await removeEntry(kind, id);
    },
  };
}

/* ---------- Bandeja entre apps ---------- */

export async function putInbox(file: AtelierFile) {
  await set(INBOX, file);
}

/** Recoge el archivo pendiente para esta app (y lo retira de la bandeja). */
export async function takeInbox(kind: AtelierKind): Promise<AtelierFile | null> {
  const f = (await get(INBOX)) as AtelierFile | undefined;
  if (!f || f.kind !== kind) return null;
  await del(INBOX);
  return f;
}

/** Ruta para abrir un documento concreto en su app. */
/** ¿Se pidió abrir la app en su menú principal? */
export const menuRequested = () => typeof window !== "undefined" && new URL(window.location.href).searchParams.has("menu");
/** Quita el `?menu` de la URL una vez leído. */
export function clearMenuParam() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has("menu")) return;
  url.searchParams.delete("menu");
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}

export const openPath = (kind: AtelierKind, id?: string) => (id ? `/${kind}?doc=${encodeURIComponent(id)}` : `/${kind}`);

/** Lee el `?doc=` de la URL y lo quita para que recargar no vuelva a abrirlo. */
export function takeDocParam(): string | null {
  if (typeof window === "undefined") return null;
  const url = new URL(window.location.href);
  const id = url.searchParams.get("doc");
  const inbox = url.searchParams.has("inbox");
  if (!id && !inbox) return null;
  url.searchParams.delete("doc");
  url.searchParams.delete("inbox");
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  return id;
}
