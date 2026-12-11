import { tt } from "@/suite/i18n";
/**
 * Formato nativo de Gremio: un contenedor JSON común a todas las apps (.gremio). Se siguen
 * abriendo los archivos .atelier del nombre anterior de la suite (mismo contenido).
 * Cada archivo lleva su tipo (`kind`), un id estable, fechas y el contenido propio de la app
 * (`payload`). Los formatos estándar (DOCX, Fountain, FDX, SVG, PDF) siguen exportándose;
 * .gremio es el que conserva todo sin pérdidas y el que cualquier app de la suite sabe abrir.
 */
export const ATELIER_EXT = ".gremio";
export const ATELIER_MIME = "application/vnd.gremio+json";
/** Extensiones que se aceptan al abrir (la actual y la anterior). */
export const ATELIER_ACCEPT = ".gremio,.atelier";
export const ATELIER_FORMAT_VERSION = 1;

export type AtelierKind = "folio" | "guion" | "vector" | "hojas" | "diapositivas" | "foto";
export const ATELIER_KINDS: AtelierKind[] = ["folio", "guion", "vector", "hojas", "diapositivas", "foto"];

export interface AtelierMeta {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  /** Texto breve para la biblioteca y la búsqueda. */
  preview?: string;
}

export interface AtelierFile<P = unknown> extends AtelierMeta {
  format: "gremio";
  formatVersion: number;
  kind: AtelierKind;
  generator: string;
  payload: P;
}

/** Tamaño máximo que se acepta al abrir un archivo (las imágenes van incrustadas). */
export const ATELIER_MAX_BYTES = 80 * 1024 * 1024;

export function wrapAtelier<P>(kind: AtelierKind, meta: AtelierMeta, payload: P): AtelierFile<P> {
  return {
    format: "gremio",
    formatVersion: ATELIER_FORMAT_VERSION,
    kind,
    generator: "Gremio",
    id: meta.id,
    title: meta.title,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    ...(meta.preview ? { preview: meta.preview.slice(0, 400) } : {}),
    payload,
  };
}

export const serializeAtelier = (file: AtelierFile) => JSON.stringify(file);

const isIso = (v: unknown) => typeof v === "string" && !Number.isNaN(Date.parse(v));

/** Lee y valida un .gremio (o un .atelier antiguo). Lanza un error en español si no es válido. */
export function parseAtelier(text: string): AtelierFile {
  if (text.length > ATELIER_MAX_BYTES) throw new Error(tt("El archivo es demasiado grande para abrirlo."));
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error(tt("El archivo no es un documento de Gremio válido (JSON dañado).")); }
  if (!raw || typeof raw !== "object") throw new Error(tt("El archivo no es un documento de Gremio."));
  const f = raw as Record<string, unknown>;
  if (f.format !== "gremio" && f.format !== "atelier") throw new Error(tt("El archivo no es un documento de Gremio."));
  if (typeof f.formatVersion !== "number" || f.formatVersion > ATELIER_FORMAT_VERSION) {
    throw new Error(tt("Este documento se creó con una versión más reciente de Gremio."));
  }
  if (!ATELIER_KINDS.includes(f.kind as AtelierKind)) throw new Error(tt("Tipo de documento desconocido: {0}.", String(f.kind)));
  if (typeof f.id !== "string" || !f.id || f.id.length > 200) throw new Error(tt("El documento no tiene un identificador válido."));
  if (typeof f.title !== "string") throw new Error(tt("El documento no tiene título."));
  if (!isIso(f.createdAt) || !isIso(f.updatedAt)) throw new Error(tt("Las fechas del documento no son válidas."));
  if (f.payload === undefined || f.payload === null || typeof f.payload !== "object") throw new Error(tt("El documento está vacío."));
  return {
    format: "gremio",
    formatVersion: f.formatVersion,
    kind: f.kind as AtelierKind,
    generator: typeof f.generator === "string" ? f.generator : "Gremio",
    id: f.id,
    title: f.title.slice(0, 300),
    createdAt: f.createdAt as string,
    updatedAt: f.updatedAt as string,
    ...(typeof f.preview === "string" ? { preview: f.preview.slice(0, 400) } : {}),
    payload: f.payload,
  };
}

export async function readAtelierFile(file: File): Promise<AtelierFile> {
  if (file.size > ATELIER_MAX_BYTES) throw new Error(tt("El archivo es demasiado grande para abrirlo."));
  return parseAtelier(await file.text());
}

export const atelierFilename = (title: string) => `${(title.trim() || "documento").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80)}${ATELIER_EXT}`;

export function downloadAtelier(file: AtelierFile) {
  const blob = new Blob([serializeAtelier(file)], { type: ATELIER_MIME });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = atelierFilename(file.title);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const isAtelierName = (name: string) => /\.(gremio|atelier)$/i.test(name);

export function newId(prefix: string) {
  const rnd = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rnd}`;
}
