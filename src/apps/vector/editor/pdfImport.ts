import { tt } from "@/suite/i18n";
/**
 * Apertura de PDF (y de .ai guardados con compatibilidad PDF, que es lo habitual en Illustrator).
 * Cada página se convierte a SVG con pdf.js y pasa por el mismo importador que los .svg, así que
 * los trazados, rellenos, trazos, imágenes y textos quedan editables. pdf.js se carga solo al
 * abrir un PDF. Se usa la versión 3, la última que incluye el convertidor a SVG.
 */
export type PdfPage = { svg: string; w: number; h: number };

const MAX_PAGES = 30;

export async function pdfToSvgs(buf: ArrayBuffer, fileName: string): Promise<{ pages: PdfPage[]; total: number }> {
  const head = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(1024, buf.byteLength)));
  if (!head.includes("%PDF")) {
    throw new Error(/\.ai$/i.test(fileName)
      ? tt("Este archivo de Illustrator no se guardó con «Crear archivo compatible con PDF», así que no se puede leer. Vuelve a guardarlo con esa opción o expórtalo como PDF o SVG.")
      : tt("El archivo no es un PDF válido."));
  }
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.js"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.js?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  // isEvalSupported: false evita que las fuentes del PDF puedan ejecutar código (CVE-2024-4367).
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, enableXfa: false }).promise;
  const pages: PdfPage[] = [];
  try {
    for (let i = 1; i <= Math.min(pdf.numPages, MAX_PAGES); i++) {
      const page = await pdf.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      const ops = await page.getOperatorList();
      const gfx = new pdfjs.SVGGraphics(page.commonObjs, page.objs, true);
      gfx.embedFonts = false;
      const svg = (await gfx.getSVG(ops, vp)) as unknown as SVGSVGElement;
      flattenText(svg);
      // pdf.js crea los elementos con prefijo (svg:g…): se pasan al espacio de nombres por defecto.
      let text = new XMLSerializer().serializeToString(svg).replace(/<(\/?)svg:/g, "<$1");
      if (!/^<svg[^>]*\sxmlns="/.test(text)) text = text.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
      pages.push({ svg: text, w: Math.round(vp.width), h: Math.round(vp.height) });
    }
  } finally {
    void pdf.destroy();
  }
  return { pages, total: pdf.numPages };
}

/**
 * pdf.js coloca cada letra con una lista de x en el <tspan>. El importador trabaja con textos
 * simples: se pasa la posición de la primera letra al <text> y se calcula el espaciado medio.
 * Las fuentes internas del PDF (g_d0_f1…) se sustituyen por una de la app.
 */
function flattenText(svg: SVGSVGElement) {
  svg.querySelectorAll("text").forEach((t) => {
    const spans = Array.from(t.querySelectorAll("tspan"));
    if (!spans.length) return;
    const s = spans[0];
    const xs = (s.getAttribute("x") ?? "0").trim().split(/\s+/).map(Number);
    t.setAttribute("x", String(xs[0] || 0));
    t.setAttribute("y", s.getAttribute("y") ?? "0");
    const fam = s.getAttribute("font-family") ?? "";
    const weight = s.getAttribute("font-weight");
    const style = s.getAttribute("font-style");
    t.setAttribute("font-family", /^g_d\d|^"?g_d/.test(fam) ? "IBM Plex Sans" : fam);
    if (s.getAttribute("font-size")) t.setAttribute("font-size", s.getAttribute("font-size")!);
    if (weight) t.setAttribute("font-weight", weight);
    if (style) t.setAttribute("font-style", style);
    if (s.getAttribute("fill")) t.setAttribute("fill", s.getAttribute("fill")!);
    if (s.getAttribute("stroke")) t.setAttribute("stroke", s.getAttribute("stroke")!);
    t.textContent = spans.map((x) => x.textContent ?? "").join("");
  });
}
