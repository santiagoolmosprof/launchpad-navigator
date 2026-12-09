/** Guardado de los libros de Cajal en el almacén común de la suite. */
import { docStore } from "@/suite/storage/registry";
import { newId, wrapAtelier, type AtelierFile } from "@/suite/storage/atelier";
import { tt } from "@/suite/i18n";
import { Calc, FErr } from "./formula";
import { display } from "./format";
import { colW, key, rowH, type Sheet, type Workbook } from "./model";
import { PALETTES } from "@/suite/brand/palette";

export const store = docStore<Workbook>("hojas");

export function newBook(title: string, sheets: Sheet[]): Workbook {
  const now = new Date().toISOString();
  return { id: newId("hoja"), title, sheets, active: 0, createdAt: now, updatedAt: now };
}

/** Texto breve para la búsqueda y los recientes. */
export function preview(book: Workbook): string {
  const s = book.sheets[0];
  const calc = new Calc(book);
  const out: string[] = [];
  for (let r = 0; r < 12 && out.length < 40; r++) for (let c = 0; c < 6; c++) {
    if (!s?.cells[key(r, c)]?.v) continue;
    const v = calc.value(0, r, c);
    if (v !== null && !(v instanceof FErr)) out.push(display(v, s.cells[key(r, c)].st));
  }
  return out.join(" · ").slice(0, 300);
}

/** Miniatura de la primera hoja (para los recientes de la portada y la biblioteca). */
export function thumbnail(book: Workbook): string | undefined {
  if (typeof document === "undefined") return undefined;
  const s = book.sheets[book.active] ?? book.sheets[0];
  const W = 360, H = 220, z = 0.62;
  const cv = document.createElement("canvas");
  cv.width = W * 2; cv.height = H * 2;
  const ctx = cv.getContext("2d");
  if (!ctx) return undefined;
  ctx.scale(2, 2);
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  const calc = new Calc(book);
  const si = book.sheets.indexOf(s);
  const T = PALETTES.hojas;
  let y = 0;
  for (let r = 0; y < H; r++) {
    const h = rowH(s, r) * z;
    let x = 0;
    for (let c = 0; x < W; c++) {
      const w = colW(s, c) * z;
      const cell = s.cells[key(r, c)];
      if (cell?.st?.bg) { ctx.fillStyle = cell.st.bg; ctx.fillRect(x, y, w, h); }
      ctx.strokeStyle = "#ECE9E0"; ctx.lineWidth = 0.5; ctx.strokeRect(x, y, w, h);
      if (cell?.v) {
        const v = calc.value(si, r, c);
        const t = display(v, cell.st);
        ctx.font = `${cell.st?.b ? 600 : 400} ${13 * z}px Inter, system-ui, sans-serif`;
        ctx.fillStyle = cell.st?.color ?? "#2a2a28";
        ctx.textBaseline = "middle";
        const right = typeof v === "number";
        ctx.textAlign = right ? "right" : "left";
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, right ? w : w * 2.5, h); ctx.clip();
        ctx.fillText(t, right ? x + w - 3 : x + 3, y + h / 2);
        ctx.restore();
      }
      x += w;
    }
    y += h;
  }
  return cv.toDataURL("image/jpeg", 0.82);
}

export async function saveBook(book: Workbook) {
  await store.put(book, {
    title: book.title || tt("Libro sin título"),
    updatedAt: book.updatedAt,
    createdAt: book.createdAt,
    preview: preview(book),
    thumb: thumbnail(book),
    meta: book.sheets.length === 1 ? tt("1 hoja") : tt("{0} hojas", book.sheets.length),
  });
}

export const toAtelier = (b: Workbook): AtelierFile<{ sheets: Sheet[]; active: number }> =>
  wrapAtelier("hojas", { id: b.id, title: b.title, createdAt: b.createdAt, updatedAt: b.updatedAt, preview: preview(b) }, { sheets: b.sheets, active: b.active });

export function fromAtelier(f: AtelierFile): Workbook {
  const p = f.payload as { sheets?: Sheet[]; active?: number };
  if (!Array.isArray(p?.sheets) || !p.sheets.length) throw new Error(tt("El archivo no contiene hojas."));
  return { id: f.id, title: f.title, sheets: p.sheets.map((s) => ({ ...s, cells: s.cells ?? {}, colW: s.colW ?? {}, rowH: s.rowH ?? {}, rows: s.rows ?? 200, cols: s.cols ?? 26 })), active: Math.min(p.active ?? 0, p.sheets.length - 1), createdAt: f.createdAt, updatedAt: f.updatedAt };
}
