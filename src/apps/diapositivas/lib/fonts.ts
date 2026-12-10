/**
 * Fuentes propias de una presentación: se guardan dentro del archivo (data URL) para que se vean
 * igual en cualquier navegador, se registran con FontFace y aparecen en los selectores de letra.
 */
import { FONTS, customFonts, fontName, themeOf, type Deck, type DeckFont, type El } from "./model";

const loaded = new Map<string, FontFace>();
const key = (f: DeckFont) => `${f.name}|${f.weight ?? 400}|${f.weightMax ?? ""}|${f.style ?? "normal"}|${f.range ?? ""}|${f.src.length}`;

/** Registra en el documento las fuentes de una presentación (las ya registradas no se repiten). */
export async function registerFonts(fonts: DeckFont[] | undefined): Promise<void> {
  if (!fonts?.length || typeof FontFace === "undefined") return;
  await Promise.all(fonts.map(async (f) => {
    const k = key(f);
    customFonts.add(f.name);
    if (loaded.has(k)) return;
    try {
      const face = new FontFace(f.name, `url(${f.src})`, { weight: f.weightMax ? `${f.weight ?? 100} ${f.weightMax}` : String(f.weight ?? 400), style: f.style ?? "normal", ...(f.range ? { unicodeRange: f.range } : {}) });
      loaded.set(k, face);
      document.fonts.add(face);
      await face.load();
    } catch { loaded.delete(k); }
  }));
}

/** Nombres de letra que se pueden elegir: las de Clara y las propias de la presentación. */
export function fontChoices(deck: Pick<Deck, "fonts"> | null | undefined): { id: string; label: string }[] {
  const own = [...new Set((deck?.fonts ?? []).map((f) => f.name))].filter((n) => !FONTS.some((x) => x.id === n));
  return [...FONTS.map((f) => ({ id: f.id, label: f.label })), ...own.map((n) => ({ id: n, label: n }))];
}

const toDataUrl = (buf: ArrayBuffer, mime: string) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result));
  r.onerror = () => rej(r.error);
  r.readAsDataURL(new Blob([buf], { type: mime }));
});

/** Familia, grosor y estilo leídos de las tablas «name» y «OS/2» de una fuente TrueType u OpenType. */
export function fontInfo(buf: ArrayBuffer): { family?: string; weight?: number; italic?: boolean } {
  try {
    const v = new DataView(buf);
    const tag = v.getUint32(0);
    if (tag !== 0x00010000 && tag !== 0x4f54544f && tag !== 0x74727565) return {};
    const n = v.getUint16(4);
    const tables: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const o = 12 + i * 16;
      tables[String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3))] = v.getUint32(o + 8);
    }
    const out: { family?: string; weight?: number; italic?: boolean } = {};
    const os2 = tables["OS/2"];
    if (os2 !== undefined) { out.weight = v.getUint16(os2 + 4); out.italic = !!(v.getUint16(os2 + 62) & 1); }
    const nm = tables.name;
    if (nm !== undefined) {
      const count = v.getUint16(nm + 2), strings = nm + v.getUint16(nm + 4);
      let best: { score: number; text: string } | null = null;
      for (let i = 0; i < count; i++) {
        const r = nm + 6 + i * 12;
        const platform = v.getUint16(r), nameId = v.getUint16(r + 6), len = v.getUint16(r + 8), off = v.getUint16(r + 10);
        if (nameId !== 16 && nameId !== 1) continue;
        let text = "";
        if (platform === 3 || platform === 0) for (let j = 0; j < len; j += 2) text += String.fromCharCode(v.getUint16(strings + off + j));
        else for (let j = 0; j < len; j++) text += String.fromCharCode(v.getUint8(strings + off + j));
        const score = (nameId === 16 ? 2 : 1) + (platform === 3 ? 1 : 0);
        if (text.trim() && (!best || score > best.score)) best = { score, text: text.trim() };
      }
      if (best) out.family = best.text;
    }
    return out;
  } catch { return {}; }
}

const MIME: Record<string, string> = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2" };

/** Lee un archivo de fuente subido por la persona. */
export async function readFontFile(file: File): Promise<DeckFont> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "ttf";
  if (!MIME[ext]) throw new Error("Formato de fuente no admitido");
  const buf = await file.arrayBuffer();
  const info = fontInfo(buf);
  const base = file.name.replace(/\.[^.]+$/, "");
  const guessW = /thin|hairline/i.test(base) ? 100 : /extra-?light|ultra-?light/i.test(base) ? 200 : /light/i.test(base) ? 300 : /medium/i.test(base) ? 500 : /semi-?bold|demi/i.test(base) ? 600 : /extra-?bold|ultra-?bold/i.test(base) ? 800 : /black|heavy/i.test(base) ? 900 : /bold/i.test(base) ? 700 : 400;
  const name = info.family ?? base.replace(/[-_ ]?(thin|hairline|extra-?light|ultra-?light|light|regular|book|medium|semi-?bold|demi-?bold|extra-?bold|ultra-?bold|bold|black|heavy|italic|oblique)+$/gi, "").replace(/[-_]+/g, " ").trim() ?? base;
  return { name: name || base, src: await toDataUrl(buf, MIME[ext]), weight: info.weight ?? guessW, style: info.italic ?? /italic|oblique/i.test(base) ? "italic" : "normal" };
}

/** Estilos distintos de una familia (los juegos de caracteres de un mismo estilo cuentan una vez). */
export function styleCount(fonts: DeckFont[] | undefined, name: string): number {
  return new Set((fonts ?? []).filter((f) => f.name === name).map((f) => `${f.weight ?? 400}-${f.weightMax ?? ""}-${f.style ?? "normal"}`)).size;
}

/**
 * Descarga una familia de Google Fonts con todos sus grosores, cursivas y juegos de caracteres
 * (latino, latino extendido, griego, cirílico…) y la guarda dentro de la presentación para que
 * funcione sin conexión. Solo hace falta conexión al añadirla.
 */
export async function googleFont(family: string): Promise<DeckFont[]> {
  const fam = family.trim().replace(/\s+/g, " ");
  const base = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fam).replace(/%20/g, "+")}`;
  const get = (axes: string) => fetch(`${base}${axes}&display=swap`).then((r) => (r.ok ? r.text() : "")).catch(() => "");
  // Primero como fuente variable (todos los grosores en un archivo); si no lo es, cada grosor por separado
  const W = [100, 200, 300, 400, 500, 600, 700, 800, 900];
  let css = await get(":ital,wght@0,100..900;1,100..900") || await get(":wght@100..900")
    || await get(`:ital,wght@${[...W.map((w) => `0,${w}`), ...W.map((w) => `1,${w}`)].join(";")}`) || await get(`:wght@${W.join(";")}`);
  if (!css) {
    // Familias estáticas con algunos grosores: se prueba cada uno y se juntan los que existen
    const parts = await Promise.all([...W.map((w) => get(`:ital,wght@0,${w}`)), ...W.map((w) => get(`:ital,wght@1,${w}`))]);
    css = parts.join("\n") || await get("");
  }
  if (!css) throw new Error("No se encontró la fuente");
  const faces = [...css.matchAll(/@font-face\s*{([^}]*)}/g)].map((m) => m[1]);
  const pick = new Map<string, { url: string; weight: number; weightMax?: number; style: "normal" | "italic"; range?: string }>();
  for (const f of faces) {
    const src = /url\(([^)]+)\)/.exec(f)?.[1];
    if (!src) continue;
    const range = /unicode-range:\s*([^;]+)/.exec(f)?.[1]?.trim();
    const wm = /font-weight:\s*(\d+)(?:\s+(\d+))?/.exec(f);
    const weight = Number(wm?.[1] ?? 400), weightMax = wm?.[2] ? Number(wm[2]) : undefined;
    const style = /font-style:\s*italic/.test(f) ? "italic" : "normal";
    pick.set(`${weight}-${weightMax ?? ""}-${style}-${range ?? ""}`, { url: src.replace(/['"]/g, ""), weight, weightMax, style, ...(range ? { range } : {}) });
  }
  if (!pick.size) throw new Error("No se encontró la fuente");
  // Un mismo archivo puede servir a varios estilos: se descarga una vez
  const files = new Map<string, Promise<string>>();
  const load = (u: string) => { if (!files.has(u)) files.set(u, fetch(u).then((r) => r.arrayBuffer()).then((b) => toDataUrl(b, "font/woff2"))); return files.get(u)!; };
  return Promise.all([...pick.values()].map(async (p) => ({ name: fam, src: await load(p.url), weight: p.weight, ...(p.weightMax && p.weightMax !== p.weight ? { weightMax: p.weightMax } : {}), style: p.style, ...(p.range ? { range: p.range } : {}) })));
}

/* ───────────── Fuentes para PowerPoint ───────────── */

const bytesOf = (src: string) => Uint8Array.from(atob(src.slice(src.indexOf(",") + 1)), (c) => c.charCodeAt(0));

/** Convierte WOFF (zlib por tabla) a SFNT. */
async function woffToSfnt(b: Uint8Array): Promise<Uint8Array> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const flavor = v.getUint32(4), num = v.getUint16(12);
  const tables: { tag: number; data: Uint8Array; sum: number }[] = [];
  for (let i = 0; i < num; i++) {
    const e = 44 + i * 20;
    const tag = v.getUint32(e), off = v.getUint32(e + 4), comp = v.getUint32(e + 8), orig = v.getUint32(e + 12), sum = v.getUint32(e + 16);
    let data = b.subarray(off, off + comp);
    if (comp < orig) data = new Uint8Array(await new Response(new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
    tables.push({ tag, data, sum });
  }
  const head = 12 + num * 16;
  const size = tables.reduce((n, t) => n + ((t.data.length + 3) & ~3), head);
  const out = new Uint8Array(size), o = new DataView(out.buffer);
  const es = Math.floor(Math.log2(num)), sr = 2 ** es * 16;
  o.setUint32(0, flavor); o.setUint16(4, num); o.setUint16(6, sr); o.setUint16(8, es); o.setUint16(10, num * 16 - sr);
  let at = head;
  tables.forEach((t, i) => {
    o.setUint32(12 + i * 16, t.tag); o.setUint32(16 + i * 16, t.sum); o.setUint32(20 + i * 16, at); o.setUint32(24 + i * 16, t.data.length);
    out.set(t.data, at); at += (t.data.length + 3) & ~3;
  });
  return out;
}

/** Datos TrueType (SFNT) de una fuente guardada, sea TTF, OTF, WOFF o WOFF2. */
export async function sfntOf(f: DeckFont): Promise<Uint8Array | null> {
  try {
    const b = bytesOf(f.src);
    const sig = String.fromCharCode(...b.subarray(0, 4));
    if (sig === "wOF2") { const { default: decompress } = await import("woff2-encoder/decompress"); return await decompress(b); }
    if (sig === "wOFF") return await woffToSfnt(b);
    return b;
  } catch { return null; }
}

/** Tablas de una fuente SFNT. */
function sfntTables(b: Uint8Array): Map<string, DataView> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out = new Map<string, DataView>();
  const n = v.getUint16(4);
  for (let i = 0; i < n; i++) {
    const e = 12 + i * 16;
    const tag = String.fromCharCode(b[e], b[e + 1], b[e + 2], b[e + 3]);
    out.set(tag, new DataView(b.buffer, b.byteOffset + v.getUint32(e + 8), v.getUint32(e + 12)));
  }
  return out;
}

/**
 * Envuelve una fuente TrueType en una cabecera Embedded OpenType (sin comprimir), el formato en que
 * PowerPoint guarda las fuentes incrustadas (.fntdata). Devuelve null si la fuente no se puede
 * incrustar: contornos CFF (PowerPoint solo incrusta TrueType) o licencia que lo prohíbe.
 */
export function toEot(ttf: Uint8Array, names: { family: string; style: string }): Uint8Array | null {
  try {
    const t = sfntTables(ttf);
    if (!t.has("glyf")) return null;
    const os2 = t.get("OS/2"), head = t.get("head");
    if (!os2 || !head) return null;
    const fsType = os2.getUint16(8);
    if ((fsType & 0x000f) === 0x0002) return null; // «Restricted License embedding»
    const str = (s: string) => { const u = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { u[i * 2] = s.charCodeAt(i) & 255; u[i * 2 + 1] = s.charCodeAt(i) >> 8; } return u; };
    const fam = str(names.family), sty = str(names.style), ver = str("Version 1.0"), full = str(`${names.family} ${names.style}`), root = new Uint8Array(0);
    const strs = [fam, sty, ver, full, root];
    const size = 80 + strs.reduce((n, s) => n + 4 + s.length, 0) + ttf.length;
    const out = new Uint8Array(size), v = new DataView(out.buffer);
    v.setUint32(0, size, true); v.setUint32(4, ttf.length, true); v.setUint32(8, 0x00020001, true); v.setUint32(12, 0, true);
    for (let i = 0; i < 10; i++) out[16 + i] = os2.getUint8(32 + i);
    out[26] = 1; // DEFAULT_CHARSET
    out[27] = os2.getUint16(62) & 1 ? 1 : 0;
    v.setUint32(28, os2.getUint16(4), true);
    v.setUint16(32, fsType, true);
    v.setUint16(34, 0x504c, true);
    for (let i = 0; i < 4; i++) v.setUint32(36 + i * 4, os2.getUint32(42 + i * 4), true);
    if (os2.byteLength >= 86) { v.setUint32(52, os2.getUint32(78), true); v.setUint32(56, os2.getUint32(82), true); }
    v.setUint32(60, head.getUint32(8), true);
    // 64-79: reservados; 80: relleno
    let at = 80;
    strs.forEach((s) => {
      v.setUint16(at, 0, true); at += 2; // relleno
      v.setUint16(at, s.length, true); at += 2;
      out.set(s, at); at += s.length;
    });
    // La versión 2.1 no lleva más campos: tras la raíz van los datos de la fuente
    out.set(ttf, at);
    v.setUint32(0, at + ttf.length, true);
    return out.subarray(0, at + ttf.length);
  } catch { return null; }
}

/** Datos de una fuente incrustada en un PowerPoint: EOT sin comprimir o TrueType directo. */
export function fromFntdata(b: Uint8Array): Uint8Array | null {
  if (b.length > 40 && b[34] === 0x4c && b[35] === 0x50) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const total = v.getUint32(0, true), data = v.getUint32(4, true), flags = v.getUint32(12, true);
    if (flags & 0x4 || flags & 0x10000000) return null; // comprimida (MTX) o cifrada
    return b.subarray(total - data, total);
  }
  const sig = String.fromCharCode(...b.subarray(0, 4));
  return sig === "\0\x01\0\0" || sig === "true" || sig === "OTTO" ? b : null;
}

export async function bytesToDataUrl(b: Uint8Array, mime: string): Promise<string> {
  return toDataUrl(b.slice().buffer, mime);
}

/** ¿Está la fuente disponible (de Clara, propia o instalada en el sistema)? */
function available(name: string, deck: Pick<Deck, "fonts">): boolean {
  if (FONTS.some((f) => f.id === name) || deck.fonts?.some((f) => f.name === name)) return true;
  if (typeof document === "undefined") return true;
  const c = document.createElement("canvas").getContext("2d");
  if (!c) return true;
  const sample = "mmmmmmmmmmlli1WQ@#";
  return ["monospace", "serif", "sans-serif"].some((fb) => {
    c.font = `40px ${fb}`; const a = c.measureText(sample).width;
    c.font = `40px "${name}", ${fb}`; return c.measureText(sample).width !== a;
  });
}

const fontsIn = (els: El[], set: Set<string>, deck: Deck) => {
  const t = themeOf(deck);
  for (const e of els) {
    if ("style" in e && e.style && typeof e.style === "object" && "font" in e.style) set.add(fontName(e.style.font, t));
    if ("html" in e && e.html) for (const m of e.html.matchAll(/font-family:\s*([^;"]+)/g)) set.add(m[1].split(",")[0].replace(/['"]/g, "").trim());
  }
};

/** Fuentes que usa la presentación y que este navegador no tiene. */
export function missingFonts(deck: Deck): string[] {
  const t = themeOf(deck);
  const used = new Set<string>([t.head, t.body]);
  for (const s of deck.slides) fontsIn(s.els, used, deck);
  if (deck.master) fontsIn(deck.master.els, used, deck);
  for (const m of deck.masters ?? []) fontsIn(m.els, used, deck);
  return [...used].filter((n) => n && !available(n, deck)).sort();
}
