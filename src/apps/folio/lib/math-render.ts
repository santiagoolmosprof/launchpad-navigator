import { mathjax } from "mathjax-full/js/mathjax.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js";

/**
 * Ecuaciones en LaTeX → SVG autónomo (trazos, sin fuentes externas). El mismo SVG se ve en el
 * editor y, pasado a PNG, viaja en las exportaciones (PDF, Word, ODT).
 * Este módulo pesa: se carga solo cuando el documento tiene ecuaciones.
 */
const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const tex = new TeX({ packages: AllPackages.filter((p) => p !== "bussproofs" && p !== "noundefined" && p !== "noerrors"), formatError: (_jax: unknown, err: { message: string }) => { throw new Error(err.message); } });
const svg = new SVG({ fontCache: "none" });
const html = mathjax.document("", { InputJax: tex, OutputJax: svg });

export interface MathSvg {
  svg: string;
  /** Medidas en ex (MathJax) para escalar con el texto. */
  width: number;
  height: number;
  /** Desplazamiento vertical (ex) para alinear con la línea base. */
  valign: number;
}

const cache = new Map<string, MathSvg>();

/** Convierte LaTeX en SVG. Lanza un error con el mensaje de TeX si la fórmula no es válida. */
export function renderMath(latex: string, display: boolean): MathSvg {
  const key = `${display ? "D" : "I"}${latex}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const node = html.convert(latex, { display, em: 16, ex: 8, containerWidth: 680 });
  const el = adaptor.firstChild(node) as Parameters<typeof adaptor.outerHTML>[0];
  const attr = (n: string) => String(adaptor.getAttribute(el, n) ?? "");
  const num = (s: string) => parseFloat(s) || 0;
  let out = adaptor.outerHTML(el);
  if (!out.includes("xmlns=")) out = out.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  const style = attr("style");
  const res: MathSvg = { svg: out, width: num(attr("width")), height: num(attr("height")), valign: num(/vertical-align:\s*(-?[\d.]+)ex/.exec(style)?.[1] ?? "0") };
  if (cache.size > 500) cache.clear();
  cache.set(key, res);
  return res;
}

/** Comprueba una fórmula: null si es válida, o el mensaje de error de TeX. */
export function mathError(latex: string): string | null {
  try { renderMath(latex, false); return null; } catch (e) { return e instanceof Error ? e.message : String(e); }
}
