import { ed, useEd } from "./store";
import type { CustomFont, Doc, Node } from "./types";

import { tt } from "@/suite/i18n";
/**
 * Fuentes propias (.ttf, .otf, .woff, .woff2). Se incrustan en el documento para que viajen con él,
 * se registran en el navegador con FontFace y se incluyen en el SVG exportado.
 */
const registered = new Map<string, FontFace>();
const MAX_BYTES = 6 * 1024 * 1024;

export const fontFormat = (file: string) => {
  const ext = file.toLowerCase().split(".").pop();
  return ext === "otf" ? "opentype" : ext === "woff" ? "woff" : ext === "woff2" ? "woff2" : "truetype";
};

export function syncFonts(fonts: CustomFont[] | undefined) {
  if (typeof document === "undefined" || !fonts) return;
  for (const f of fonts) {
    if (registered.has(f.family)) continue;
    const face = new FontFace(f.family, `url(${f.data})`);
    registered.set(f.family, face);
    face.load().then(() => {
      document.fonts.add(face);
      // Al cargar, cambian las medidas del texto: se vuelve a componer.
      useEd.setState({ fontTick: useEd.getState().fontTick + 1 });
    }).catch(() => { registered.delete(f.family); ed().notify(tt("No se pudo cargar la fuente «{0}».", f.family), "error"); });
  }
}

const readAsDataURL = (file: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(r.error); r.readAsDataURL(file); });

export async function addFontFile(file: File) {
  if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) return ed().notify(tt("Formatos admitidos: .ttf, .otf, .woff y .woff2."), "error");
  if (file.size > MAX_BYTES) return ed().notify(tt("La fuente pesa más de 6 MB: se incrusta en el documento y lo haría muy pesado."), "error");
  const family = file.name.replace(/\.(ttf|otf|woff2?)$/i, "").replace(/[-_]+/g, " ").replace(/\s+(Regular|Normal)$/i, "").trim() || "Fuente";
  const raw = await readAsDataURL(file);
  // El tipo MIME del navegador suele faltar para fuentes: se fija para que FontFace y el SVG lo acepten.
  const data = raw.replace(/^data:[^;,]*/, `data:font/${fontFormat(file.name) === "opentype" ? "otf" : fontFormat(file.name) === "truetype" ? "ttf" : fontFormat(file.name)}`);
  const { doc, selection } = ed();
  if (doc.fonts?.some((f) => f.family === family)) return ed().notify(tt("«{0}» ya está en el documento.", family));
  ed().commit("Cargar fuente", (d) => {
    (d.fonts ??= []).push({ family, data, file: file.name });
    // Se aplica al texto seleccionado.
    const apply = (n: Node) => { if (n.type === "text") n.font = family; if (n.type === "group") n.children.forEach(apply); };
    for (const id of selection) {
      const rec = (ns: Node[]) => ns.forEach((n) => { if (n.id === id) apply(n); else if (n.type === "group") rec(n.children); });
      d.layers.forEach((l) => rec(l.children));
    }
  });
  ed().notify(tt("Fuente «{0}» añadida al documento.", family));
}

/** Bytes de una fuente propia para contornear texto (opentype.js no lee woff2). */
export function customFontBuffer(doc: Doc, family: string): ArrayBuffer | null {
  const f = doc.fonts?.find((x) => x.family === family);
  if (!f || fontFormat(f.file) === "woff2") return null;
  const b64 = f.data.slice(f.data.indexOf(",") + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** Reglas @font-face de las fuentes propias usadas, para el SVG exportado. */
export function fontFaceCss(doc: Doc): string {
  if (!doc.fonts?.length) return "";
  const used = new Set<string>();
  const rec = (n: Node) => { if (n.type === "text") used.add(n.font); if (n.type === "group") n.children.forEach(rec); };
  doc.layers.forEach((l) => l.children.forEach(rec));
  doc.symbols?.forEach((s) => s.children.forEach(rec));
  return doc.fonts.filter((f) => used.has(f.family)).map((f) => `@font-face{font-family:"${f.family}";src:url(${f.data}) format("${fontFormat(f.file)}");}`).join("");
}
