/** Comprobador de accesibilidad de Clara: texto alternativo, contraste, títulos, tamaño y orden de lectura. */
import { tt } from "@/suite/i18n";
import { bgOf, color, frameOf, plain, themeOf, type Deck, type El, type Slide } from "./model";

export type Issue = { id: string; si: number; el?: string; level: "error" | "warn"; kind: "alt" | "desc" | "title" | "contrast" | "small" | "dup"; msg: string };

function rgb(c: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(c.trim());
  if (m) { const h = m[1].length === 3 ? m[1].split("").map((x) => x + x).join("") : m[1]; return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]; }
  const r = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(c);
  return r ? [Number(r[1]), Number(r[2]), Number(r[3])] : null;
}
const lum = ([r, g, b]: [number, number, number]) => {
  const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
/** Relación de contraste WCAG entre dos colores (null si no se puede calcular). */
export function contrast(a: string, b: string): number | null {
  const A = rgb(a), B = rgb(b);
  if (!A || !B) return null;
  const [x, y] = [lum(A), lum(B)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const label = (e: El) => ("name" in e && e.name) || ("html" in e && e.html && e.kind !== "embed" ? plain(e.html).slice(0, 40) : "") || "";

/** Lista de problemas de la presentación. */
export function checkDeck(deck: Deck): Issue[] {
  const t = themeOf(deck), f = frameOf(deck);
  const out: Issue[] = [];
  const titles = new Map<string, number[]>();
  deck.slides.forEach((s, si) => {
    if (s.hidden) return;
    const title = s.els.find((e) => e.role === "title" && "html" in e && plain(e.html));
    if (!title) out.push({ id: `t-${s.id}`, si, level: "warn", kind: "title", msg: tt("La diapositiva no tiene título: los lectores de pantalla y el índice la anuncian sin nombre.") });
    else { const k = plain((title as { html: string }).html).trim().toLowerCase(); titles.set(k, [...(titles.get(k) ?? []), si]); }
    const bg = color(bgOf(s, f), t, t.bg);
    for (const e of s.els) {
      if (e.decorative) continue;
      if (e.kind === "image" && !e.alt?.trim()) out.push({ id: `a-${e.id}`, si, el: e.id, level: "error", kind: "alt", msg: tt("Imagen sin texto alternativo.") });
      if ((e.kind === "chart" || e.kind === "table" || e.kind === "embed" || (e.kind === "shape" && e.icon) || (e.kind === "media" && e.media === "video")) && !e.desc?.trim())
        out.push({ id: `d-${e.id}`, si, el: e.id, level: "warn", kind: "desc", msg: e.kind === "chart" ? tt("Gráfico sin descripción.") : e.kind === "table" ? tt("Tabla sin descripción.") : e.kind === "media" ? tt("Vídeo sin descripción.") : tt("Elemento visual sin descripción.") });
      if ((e.kind === "text" || (e.kind === "shape" && e.html)) && plain(e.html ?? "")) {
        const st = e.style ?? {};
        const ink = color(st.color ?? (e.kind === "shape" ? "@altInk" : "@ink"), t);
        const back = e.kind === "text" ? (e.grad ? color(e.grad.from, t) : e.fill ? color(e.fill, t) : bg) : e.grad ? color(e.grad.from, t) : color(e.fill, t, bg);
        const size = st.size ?? 40, big = size >= 48 || (st.bold && size >= 37);
        const cr = contrast(ink, back);
        if (cr !== null && cr < (big ? 3 : 4.5)) out.push({ id: `c-${e.id}`, si, el: e.id, level: cr < 2.5 ? "error" : "warn", kind: "contrast", msg: tt("Contraste bajo ({0}:1) en «{1}».", cr.toFixed(1), label(e)) });
        if (size < 20) out.push({ id: `s-${e.id}`, si, el: e.id, level: "warn", kind: "small", msg: tt("Texto muy pequeño ({0} pt) en «{1}»: se leerá mal proyectado.", Math.round(size * 0.75), label(e)) });
      }
    }
  });
  for (const [, list] of titles) if (list.length > 1) for (const si of list.slice(1)) out.push({ id: `u-${deck.slides[si].id}`, si, level: "warn", kind: "dup", msg: tt("Título repetido (igual que la diapositiva {0}).", list[0] + 1) });
  return out;
}

/** Orden de lectura de una diapositiva: el guardado, o el de las capas (de abajo arriba). */
export function readingOrder(s: Slide): El[] {
  const els = s.els.filter((e) => !e.decorative);
  if (!s.readOrder?.length) return els;
  const pos = new Map(s.readOrder.map((id, i) => [id, i]));
  return [...els].sort((a, b) => (pos.get(a.id) ?? 1e6 + els.indexOf(a)) - (pos.get(b.id) ?? 1e6 + els.indexOf(b)));
}

/** Texto de una diapositiva para lectores de pantalla, en orden de lectura. */
export function spokenText(s: Slide): string {
  return readingOrder(s).map((e) => (e.kind === "image" ? e.alt : "html" in e && e.html && e.kind !== "embed" ? plain(e.html) : e.desc) ?? "").filter(Boolean).join(". ");
}
