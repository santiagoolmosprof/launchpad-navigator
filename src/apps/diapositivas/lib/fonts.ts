/**
 * Fuentes propias de una presentación: se guardan dentro del archivo (data URL) para que se vean
 * igual en cualquier navegador, se registran con FontFace y aparecen en los selectores de letra.
 */
import { FONTS, customFonts, fontName, themeOf, type Deck, type DeckFont, type El } from "./model";

const loaded = new Map<string, FontFace>();
const key = (f: DeckFont) => `${f.name}|${f.weight ?? 400}|${f.style ?? "normal"}|${f.src.length}`;

/** Registra en el documento las fuentes de una presentación (las ya registradas no se repiten). */
export async function registerFonts(fonts: DeckFont[] | undefined): Promise<void> {
  if (!fonts?.length || typeof FontFace === "undefined") return;
  await Promise.all(fonts.map(async (f) => {
    const k = key(f);
    customFonts.add(f.name);
    if (loaded.has(k)) return;
    try {
      const face = new FontFace(f.name, `url(${f.src})`, { weight: String(f.weight ?? 400), style: f.style ?? "normal" });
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

/**
 * Descarga una familia de Google Fonts (normal, negrita y sus cursivas, juego latino) y la guarda
 * dentro de la presentación para que funcione sin conexión.
 */
export async function googleFont(family: string): Promise<DeckFont[]> {
  const fam = family.trim().replace(/\s+/g, " ");
  const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fam).replace(/%20/g, "+")}:ital,wght@0,400;0,700;1,400;1,700&display=swap`;
  let css = await fetch(url).then((r) => (r.ok ? r.text() : ""));
  if (!css) css = await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(fam).replace(/%20/g, "+")}&display=swap`).then((r) => (r.ok ? r.text() : ""));
  if (!css) throw new Error("No se encontró la fuente");
  const faces = [...css.matchAll(/@font-face\s*{([^}]*)}/g)].map((m) => m[1]);
  const pick = new Map<string, { url: string; weight: number; style: "normal" | "italic" }>();
  for (const f of faces) {
    const src = /url\(([^)]+)\)/.exec(f)?.[1];
    if (!src) continue;
    const range = /unicode-range:\s*([^;]+)/.exec(f)?.[1] ?? "";
    const latin = !range || /U\+0000-00FF/i.test(range);
    if (!latin) continue;
    const weight = Number(/font-weight:\s*(\d+)/.exec(f)?.[1] ?? 400);
    const style = /font-style:\s*italic/.test(f) ? "italic" : "normal";
    pick.set(`${weight}-${style}`, { url: src.replace(/['"]/g, ""), weight, style });
  }
  if (!pick.size) throw new Error("No se encontró la fuente");
  return Promise.all([...pick.values()].map(async (p) => {
    const buf = await fetch(p.url).then((r) => r.arrayBuffer());
    return { name: fam, src: await toDataUrl(buf, "font/woff2"), weight: p.weight, style: p.style };
  }));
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
  return [...used].filter((n) => n && !available(n, deck)).sort();
}
