import type { AtelierKind } from "./storage/atelier";

/**
 * Portapapeles común de la suite. Al copiar se escriben tres versiones a la vez:
 * - text/plain: para cualquier programa;
 * - text/html: con formato, para Word, Google Docs o el correo;
 * - application/x-atelier+json: los datos completos, para pegar en otra app de la suite sin
 *   perder nada (tipos de elemento de guion, estilos…).
 * Algunos navegadores descartan los tipos propios al pegar entre pestañas; por eso los datos
 * también viajan dentro del HTML, en un atributo que las apps de la suite saben leer.
 */
export const ATELIER_CLIP_TYPE = "application/x-atelier+json";
const ATTR = "data-atelier-clip";

export type ClipPayload = { kind: AtelierKind; type: string; data: unknown };

function toB64(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const fromB64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));

/** Rellena el portapapeles de un evento copy/cut. */
export function writeClip(dt: DataTransfer, opts: { text: string; html: string; payload: ClipPayload }) {
  const json = JSON.stringify(opts.payload);
  dt.setData("text/plain", opts.text);
  dt.setData("text/html", `<meta charset="utf-8"><span ${ATTR}="${toB64(json)}"></span>${opts.html}`);
  try { dt.setData(ATELIER_CLIP_TYPE, json); } catch { /* el navegador no admite tipos propios */ }
}

function valid(x: unknown): ClipPayload | null {
  if (!x || typeof x !== "object") return null;
  const p = x as Record<string, unknown>;
  return typeof p.kind === "string" && typeof p.type === "string" && "data" in p ? (p as ClipPayload) : null;
}

/** Lee los datos de la suite de un evento paste, si los hay. */
export function readClip(dt: DataTransfer | null): ClipPayload | null {
  if (!dt) return null;
  try {
    const direct = dt.getData(ATELIER_CLIP_TYPE);
    if (direct) return valid(JSON.parse(direct));
  } catch { /* sigue con el HTML */ }
  const html = dt.getData("text/html");
  const m = html && new RegExp(`${ATTR}="([A-Za-z0-9+/=]+)"`).exec(html);
  if (!m) return null;
  try { return valid(JSON.parse(fromB64(m[1]))); } catch { return null; }
}

/** Quita el marcador de datos del HTML (para pegarlo como HTML normal). */
export const stripClipMarker = (html: string) => html.replace(new RegExp(`<span ${ATTR}="[^"]*"></span>`, "g"), "");
