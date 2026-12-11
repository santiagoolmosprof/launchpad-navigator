/**
 * OpenRaster (.ora): formato abierto con capas que leen y escriben Krita, GIMP y MyPaint.
 * Es un ZIP con `mimetype` (sin comprimir y el primero), `stack.xml`, un PNG por capa,
 * `mergedimage.png` y `Thumbnails/thumbnail.png`.
 *
 * Correspondencias con Goya:
 * - Grupos → `<stack>` anidados; capas de píxeles → `<layer>` recortadas a sus teselas con
 *   contenido (atributos x/y), de modo que un lienzo 4K casi vacío pesa poco.
 * - Opacidad, visibilidad, bloqueo (`edit-locked`) y modos de fusión → atributos estándar.
 * - Máscara de recorte → `svg:src-atop`, que en OpenRaster equivale a recortar a lo de debajo.
 * - Máscaras de capa: OpenRaster no las tiene; se aplican a los píxeles al exportar.
 * - Capas de ajuste: no existen en el formato; se omiten y se informa de cuántas.
 */
import JSZip from "jszip";
import { BLENDS, PaintDocument, TILE, context, coords, makeLayer, surface, tileKeys, type Blend, type Layer } from "./document";

export const ORA_MIME = "image/openraster";

const toSvg: Record<Blend, string> = {
  "source-over": "svg:src-over", multiply: "svg:multiply", screen: "svg:screen", overlay: "svg:overlay", darken: "svg:darken",
  lighten: "svg:lighten", "color-dodge": "svg:color-dodge", "color-burn": "svg:color-burn", "hard-light": "svg:hard-light",
  "soft-light": "svg:soft-light", difference: "svg:difference", exclusion: "svg:exclusion", hue: "svg:hue", saturation: "svg:saturation",
  color: "svg:color", luminosity: "svg:luminosity", lighter: "svg:plus",
};
const fromSvg = new Map<string, Blend>(Object.entries(toSvg).map(([k, v]) => [v, k as Blend]));

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const png = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(Error("PNG encoding failed."))), "image/png"));

/** Recorta una capa a sus teselas con contenido y le aplica su máscara. */
function layerImage(layer: Layer) {
  const keys = [...layer.pixels.keys()];
  if (!keys.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const k of keys) { const [x, y] = coords(k); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const out = surface((x1 - x0 + 1) * TILE, (y1 - y0 + 1) * TILE), ctx = context(out);
  for (const [k, tile] of layer.pixels) {
    const [x, y] = coords(k), dx = (x - x0) * TILE, dy = (y - y0) * TILE;
    ctx.drawImage(tile, dx, dy);
    if (layer.mask) {
      const m = layer.mask.get(k);
      ctx.save(); ctx.beginPath(); ctx.rect(dx, dy, TILE, TILE); ctx.clip();
      ctx.globalCompositeOperation = "destination-in";
      if (m) ctx.drawImage(m, dx, dy); else ctx.clearRect(dx, dy, TILE, TILE);
      ctx.restore();
    }
  }
  return { canvas: out, x: x0 * TILE, y: y0 * TILE };
}

export async function exportOpenRaster(doc: PaintDocument): Promise<{ blob: Blob; skipped: number }> {
  const zip = new JSZip();
  zip.file("mimetype", ORA_MIME, { compression: "STORE" });
  let n = 0, skipped = 0;
  const attrs = (l: Layer) => `name="${esc(l.name)}" opacity="${l.opacity.toFixed(3)}" visibility="${l.visible ? "visible" : "hidden"}"${l.locked ? ' edit-locked="true"' : ""}`;
  const stack = async (parentId: string | undefined, depth: number): Promise<string> => {
    let xml = "";
    for (const l of [...doc.siblings(parentId)].reverse()) {
      const pad = "  ".repeat(depth);
      if (l.group) {
        xml += `${pad}<stack ${attrs(l)} composite-op="${toSvg[l.blend]}" isolation="isolate">\n${await stack(l.id, depth + 1)}${pad}</stack>\n`;
      } else if (l.adjustment) {
        skipped++;
      } else {
        const img = layerImage(l);
        const src = `data/layer${n++}.png`;
        const canvas = img?.canvas ?? surface(1, 1);
        zip.file(src, await png(canvas));
        const op = l.clip ? "svg:src-atop" : toSvg[l.blend];
        xml += `${pad}<layer ${attrs(l)} composite-op="${op}" src="${src}" x="${img?.x ?? 0}" y="${img?.y ?? 0}"${l.alphaLocked ? ' alpha-preserve="true"' : ""}/>\n`;
      }
    }
    return xml;
  };
  const body = await stack(undefined, 2);
  const dpi = Math.round(doc.dpi);
  zip.file("stack.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<image version="0.0.5" w="${doc.width}" h="${doc.height}" xres="${dpi}" yres="${dpi}">\n  <stack>\n${body}  </stack>\n</image>\n`);
  const merged = doc.flatten();
  zip.file("mergedimage.png", await png(merged));
  const s = Math.min(1, 256 / Math.max(doc.width, doc.height));
  const thumb = surface(Math.max(1, Math.round(doc.width * s)), Math.max(1, Math.round(doc.height * s)));
  context(thumb).drawImage(merged, 0, 0, thumb.width, thumb.height);
  zip.file("Thumbnails/thumbnail.png", await png(thumb));
  const blob = await zip.generateAsync({ type: "blob", mimeType: ORA_MIME, compression: "DEFLATE" });
  return { blob, skipped };
}

const MAX_SIDE = 16384;

export async function importOpenRaster(file: Blob, fallbackName = "OpenRaster"): Promise<PaintDocument> {
  const zip = await JSZip.loadAsync(file);
  const mime = await zip.file("mimetype")?.async("string");
  if (mime !== undefined && mime.trim() !== ORA_MIME) throw Error("This is not an OpenRaster file.");
  const xml = await zip.file("stack.xml")?.async("string");
  if (!xml) throw Error("The OpenRaster file has no stack.xml.");
  const dom = new DOMParser().parseFromString(xml, "application/xml");
  const image = dom.querySelector("image");
  if (!image || dom.querySelector("parsererror")) throw Error("Invalid OpenRaster stack.xml.");
  const w = Number(image.getAttribute("w")), h = Number(image.getAttribute("h"));
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > MAX_SIDE || h > MAX_SIDE) throw Error("Unsupported OpenRaster canvas size.");
  const dpi = Number(image.getAttribute("xres")) || 300;
  const doc = new PaintDocument(fallbackName, w, h, dpi);
  const layers: Layer[] = [];
  const common = (el: Element, l: Layer) => {
    l.name = el.getAttribute("name") || l.name;
    const op = Number(el.getAttribute("opacity") ?? "1");
    l.opacity = Number.isFinite(op) ? Math.max(0, Math.min(1, op)) : 1;
    l.visible = el.getAttribute("visibility") !== "hidden";
    l.locked = el.getAttribute("edit-locked") === "true";
    const c = el.getAttribute("composite-op") ?? "svg:src-over";
    if (c === "svg:src-atop") l.clip = true;
    else l.blend = fromSvg.get(c) ?? "source-over";
    if (!BLENDS.includes(l.blend)) l.blend = "source-over";
  };
  // stack.xml va de arriba abajo; Goya guarda de abajo arriba
  const visit = async (el: Element, parentId: string | undefined, depth: number) => {
    const kids = [...el.children].filter((c) => c.tagName === "stack" || c.tagName === "layer").reverse();
    for (const c of kids) {
      if (c.tagName === "stack") {
        const g = makeLayer("Group"); g.group = true; if (parentId) g.parentId = parentId; common(c, g);
        layers.push(g);
        if (depth < 12) await visit(c, g.id, depth + 1);
      } else {
        const src = c.getAttribute("src") ?? "";
        const entry = zip.file(src);
        const l = makeLayer("Layer"); if (parentId) l.parentId = parentId; common(c, l);
        l.alphaLocked = c.getAttribute("alpha-preserve") === "true" || undefined;
        if (entry && /\.png$/i.test(src)) {
          const bmp = await createImageBitmap(await entry.async("blob"));
          try {
            const ox = Math.round(Number(c.getAttribute("x")) || 0), oy = Math.round(Number(c.getAttribute("y")) || 0);
            for (const key of tileKeys({ x: ox, y: oy, w: bmp.width, h: bmp.height }, w, h)) {
              const [tx, ty] = coords(key), tile = surface(), ctx = context(tile);
              ctx.drawImage(bmp, ox - tx * TILE, oy - ty * TILE);
              // Solo se guardan las teselas con algo pintado
              const d = ctx.getImageData(0, 0, TILE, TILE).data;
              let any = false;
              for (let i = 3; i < d.length; i += 4) if (d[i]) { any = true; break; }
              if (any) l.pixels.set(key, tile);
            }
          } finally { bmp.close(); }
        }
        layers.push(l);
      }
    }
  };
  const root = image.querySelector(":scope > stack");
  if (root) await visit(root, undefined, 0);
  if (!layers.some((l) => !l.group)) layers.push(makeLayer("Layer"));
  doc.layers = layers;
  doc.active = [...layers].reverse().find((l) => !l.group)!.id;
  return doc;
}
