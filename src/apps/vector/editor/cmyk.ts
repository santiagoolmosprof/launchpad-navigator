import { tt } from "@/suite/i18n";
/**
 * CMYK sin perfiles ICC. Un modelo de Neugebauer con las ocho combinaciones de tintas de proceso
 * sobre papel estucado (valores aproximados a FOGRA39, en sRGB) predice cómo se imprime una mezcla
 * C, M, Y, K. La separación RGB→CMYK busca la mezcla que más se acerca al color (con generación de
 * negro y un máximo de 300 % de tinta), así que los colores imprimibles se conservan y los que no
 * caben en la gama (azules, verdes y naranjas muy vivos de pantalla) se acercan a lo posible.
 * Sirve para detectar problemas; no sustituye una prueba de color con el perfil de la imprenta.
 */
export type CMYK = [number, number, number, number]; // 0..1
type RGB = [number, number, number];

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v: number) => { v = Math.max(0, Math.min(1, v)); return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055; };
const YN = 2; // factor de Yule-Nielsen (ganancia de punto)
const prim = (r: number, g: number, b: number) => [r, g, b].map((v) => lin(v / 255) ** (1 / YN)) as RGB;
// Índice: bit 0 = cian, bit 1 = magenta, bit 2 = amarillo.
const NEU: RGB[] = [prim(255, 255, 255), prim(0, 158, 224), prim(226, 0, 122), prim(46, 49, 143), prim(255, 237, 0), prim(0, 150, 64), prim(226, 35, 26), prim(50, 47, 45)];
const KINK = prim(35, 31, 32);

/** Color sRGB (0..1) que se obtiene al imprimir la mezcla. */
export function cmykToRgb(c: number, m: number, y: number, k: number): RGB {
  const o: RGB = [0, 0, 0];
  for (let i = 0; i < 8; i++) {
    const w = (i & 1 ? c : 1 - c) * (i & 2 ? m : 1 - m) * (i & 4 ? y : 1 - y);
    for (let ch = 0; ch < 3; ch++) o[ch] += w * NEU[i][ch];
  }
  return o.map((v, ch) => gam((v * (1 - k * (1 - KINK[ch]))) ** YN)) as RGB;
}

const sepCache = new Map<string, CMYK>();
/** Separación: la mezcla CMYK cuya impresión más se parece al color. */
export function rgbToCmyk(r: number, g: number, b: number): CMYK {
  const key = `${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)}`;
  const hit = sepCache.get(key);
  if (hit) return hit;
  const t: RGB = [r, g, b];
  const mx = Math.max(r, g, b);
  const k = Math.max(0, Math.min(1, (1 - mx) * 0.9 - 0.05));
  let x = mx > 0 ? [0, 1, 2].map((i) => (0.8 * (mx - t[i])) / mx) : [1, 1, 1];
  for (let it = 0; it < 25; it++) {
    // Gauss-Newton amortiguado con jacobiano numérico, limitado a [0, 1].
    const f = cmykToRgb(x[0], x[1], x[2], k);
    const e = f.map((v, i) => v - t[i]);
    if (Math.hypot(...e) < 1e-4) break;
    const J = [0, 1, 2].map((j) => { const xx = [...x]; xx[j] += 1e-4; const fj = cmykToRgb(xx[0], xx[1], xx[2], k); return fj.map((v, i) => (v - f[i]) / 1e-4); });
    // J[j][i] = ∂f_i/∂x_j → JᵀJ y Jᵀe
    const JtJ = [0, 1, 2].map((p) => [0, 1, 2].map((q) => J[p].reduce((s2, v, i) => s2 + v * J[q][i], 0) + (p === q ? 1e-4 : 0)));
    const Jte = [0, 1, 2].map((p) => -J[p].reduce((s2, v, i) => s2 + v * e[i], 0));
    const d = solve(JtJ, Jte);
    x = x.map((v, i) => Math.max(0, Math.min(1, v + (Number.isFinite(d[i]) ? d[i] : 0))));
  }
  // Máximo de tinta total del 300 %.
  const tot = x[0] + x[1] + x[2] + k;
  if (tot > 3) { const f = (3 - k) / (x[0] + x[1] + x[2]); x = x.map((v) => v * f); }
  const res = [x[0], x[1], x[2], k] as CMYK;
  if (sepCache.size > 5000) sepCache.clear();
  sepCache.set(key, res);
  return res;
}

/** Color aproximado del RGB una vez impreso en CMYK. */
export function proofRgb(r: number, g: number, b: number): RGB {
  const s = rgbToCmyk(r, g, b);
  return cmykToRgb(s[0], s[1], s[2], s[3]);
}

/** Color imprimible más cercano (se repite la proyección hasta que se estabiliza). */
export function printable(r: number, g: number, b: number): RGB {
  let c: RGB = [r, g, b];
  for (let i = 0; i < 6; i++) { const p = proofRgb(...c); if (Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) < 0.004) return p; c = p; }
  return c;
}

/** ¿Se verá el color notablemente distinto al imprimirlo? */
export function outOfGamut(r: number, g: number, b: number) {
  const p = proofRgb(r, g, b);
  return Math.hypot(p[0] - r, p[1] - g, p[2] - b) > 0.06;
}

const hexRe = /^#[0-9a-f]{6}$/i;
const proofCache = new WeakMap<object, unknown>();
/**
 * Copia del documento con cada color sustituido por su versión impresa, para la prueba de
 * impresión en pantalla (exacta para colores planos y degradados; las imágenes no cambian).
 */
export function proofDoc<T extends object>(doc: T): T {
  const hit = proofCache.get(doc);
  if (hit) return hit as T;
  const memo = new Map<string, string>();
  const conv = (h: string) => {
    let o = memo.get(h);
    if (!o) {
      const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
      o = "#" + proofRgb(v[0], v[1], v[2]).map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
      memo.set(h, o);
    }
    return o;
  };
  const walkV = (v: unknown): unknown => {
    if (typeof v === "string") return hexRe.test(v) ? conv(v) : v;
    if (Array.isArray(v)) return v.map(walkV);
    if (v && typeof v === "object") { const o: Record<string, unknown> = {}; for (const [k, x] of Object.entries(v)) o[k] = k === "id" || k === "href" ? x : walkV(x); return o; }
    return v;
  };
  const res = walkV(doc) as T;
  proofCache.set(doc, res);
  return res;
}

function solve(M: number[][], v: number[]) {
  const n = v.length, a = M.map((r, i) => [...r, v[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = a[r][c] / a[c][c]; for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k]; }
  }
  return a.map((r, i) => r[n] / r[i]);
}

/* ---------------- PDF en CMYK ---------------- */

const n = (x: number) => (Math.round(x * 10000) / 10000).toString();
let exact: { rgb: RGB; cmyk: CMYK }[] = [];
const cmykStr = (r: number, g: number, b: number) => {
  // Colores definidos en CMYK en el documento: se escriben con sus valores exactos.
  const hit = exact.find((e) => Math.abs(e.rgb[0] - r) < 0.008 && Math.abs(e.rgb[1] - g) < 0.008 && Math.abs(e.rgb[2] - b) < 0.008);
  return (hit ? hit.cmyk : rgbToCmyk(r, g, b)).map(n).join(" ");
};
const NUM = String.raw`(-?(?:\d+\.?\d*|\.\d+))`;
const RGB_OP = new RegExp(String.raw`(^|[\s\]])${NUM}\s+${NUM}\s+${NUM}\s+(rg|RG)(?=[\s]|$)`, "g");
const GRAY_OP = new RegExp(String.raw`(^|[\s\]])${NUM}\s+(g|G)(?=[\s]|$)`, "g");

/**
 * Pasa a CMYK un PDF generado por jsPDF (flujos sin comprimir): los colores de relleno y trazo,
 * los grises (a solo negro) y los degradados. Las imágenes incrustadas siguen en RGB. Se
 * reconstruye la tabla de referencias cruzadas porque cambian las longitudes.
 */
export function pdfToCmyk(bytes: Uint8Array, known: { color: string; cmyk: CMYK }[] = []): { bytes: Uint8Array; rgbImages: number } {
  exact = known.map((k) => ({ rgb: [1, 3, 5].map((i) => parseInt(k.color.slice(i, i + 2), 16) / 255) as RGB, cmyk: k.cmyk }));
  const s = latin1(bytes);
  const first = s.search(/\d+ 0 obj\n/);
  const header = s.slice(0, first);
  const objs = new Map<number, string>();
  const re = /(\d+) 0 obj\n([\s\S]*?)\nendobj\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) objs.set(+m[1], m[2]);
  const trailer = /trailer\s*(<<[\s\S]*?>>)\s*startxref/.exec(s)?.[1];
  if (!trailer || !objs.size) throw new Error(tt("No se pudo convertir el PDF a CMYK."));
  let rgbImages = 0;

  for (const [id, body] of objs) {
    const st = /^([\s\S]*?)stream\n([\s\S]*)\nendstream$/.exec(body);
    if (!st) {
      let b = body;
      if (/\/ShadingType/.test(b)) b = b.replace(/\/ColorSpace\s*\/DeviceRGB/, "/ColorSpace /DeviceCMYK");
      if (/\/FunctionType\s+2/.test(b)) b = b.replace(/\/(C0|C1)\s*\[\s*([^\]]+)\]/g, (all, k: string, v: string) => {
        const c = v.trim().split(/\s+/).map(Number);
        return c.length === 3 ? `/${k} [${cmykStr(c[0], c[1], c[2])}]` : all;
      });
      objs.set(id, b);
      continue;
    }
    let [, dict, data] = st;
    if (/\/Subtype\s*\/Image/.test(dict)) { if (/DeviceRGB/.test(dict)) rgbImages++; continue; }
    const filter = /\/Filter\s*\/(\w+)/.exec(dict)?.[1];
    if (/\/FunctionType\s+0/.test(dict) && filter === "ASCIIHexDecode" && /\/Range\s*\[(\s*[\d.]+){6}\s*\]/.test(dict)) {
      // Degradado muestreado: cada muestra RGB de 8 bits pasa a CMYK.
      const hex = data.replace(/[\s>]/g, "");
      let out = "";
      for (let i = 0; i + 6 <= hex.length; i += 6) {
        const rgb = [0, 2, 4].map((o) => parseInt(hex.slice(i + o, i + o + 2), 16) / 255);
        out += rgbToCmyk(rgb[0], rgb[1], rgb[2]).map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
      }
      data = out + ">";
      dict = dict.replace(/\/Range\s*\[[^\]]*\]/, "/Range [0.0 1.0 0.0 1.0 0.0 1.0 0.0 1.0]").replace(/\/Decode\s*\[[^\]]*\]/, "/Decode [0.0 1.0 0.0 1.0 0.0 1.0 0.0 1.0]");
    } else if (!filter) {
      // Flujo de contenido: «r g b rg» → «c m y k k», «x g» → «0 0 0 k k».
      data = data
        .replace(RGB_OP, (_a, pre: string, r: string, g: string, b: string, op: string) => `${pre}${cmykStr(+r, +g, +b)} ${op === "rg" ? "k" : "K"}`)
        .replace(GRAY_OP, (_a, pre: string, v: string, op: string) => `${pre}0 0 0 ${n(1 - +v)} ${op === "g" ? "k" : "K"}`);
    } else continue;
    dict = dict.replace(/\/Length\s+\d+/, `/Length ${data.length}`);
    objs.set(id, `${dict}stream\n${data}\nendstream`);
  }

  // Reconstrucción con offsets nuevos.
  let out = header;
  const size = Math.max(...objs.keys()) + 1;
  const offs = new Array<number>(size).fill(-1);
  for (const id of [...objs.keys()].sort((a, b) => a - b)) {
    offs[id] = out.length;
    out += `${id} 0 obj\n${objs.get(id)}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let i = 1; i < size; i++) out += offs[i] < 0 ? "0000000000 65535 f \n" : `${String(offs[i]).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n${trailer.replace(/\/Size\s+\d+/, `/Size ${size}`)}\nstartxref\n${xref}\n%%EOF\n`;
  const res = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) res[i] = out.charCodeAt(i) & 0xff;
  return { bytes: res, rgbImages };
}

function latin1(b: Uint8Array) {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return s;
}
