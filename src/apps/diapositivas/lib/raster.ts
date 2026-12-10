/** Dibujo de una diapositiva en un lienzo (miniaturas de los recientes y exportar a PNG). */
import { SH, SW, color, fontName, plain, type Deck, type El, type Slide, type Theme, THEMES } from "./model";
import { shapePath } from "./geom";
import { seriesColor } from "./chart";

const imgCache = new Map<string, Promise<HTMLImageElement | null>>();
function loadImg(src: string): Promise<HTMLImageElement | null> {
  let p = imgCache.get(src);
  if (!p) {
    p = new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
    if (imgCache.size > 60) imgCache.clear();
    imgCache.set(src, p);
  }
  return p;
}

function wrap(ctx: CanvasRenderingContext2D, line: string, max: number): string[] {
  const words = line.split(/\s+/);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > max && cur) { out.push(cur); cur = w; } else cur = t;
  }
  out.push(cur);
  return out;
}

function drawText(ctx: CanvasRenderingContext2D, el: El, html: string, t: Theme, st: { font?: string; size?: number; color?: string; align?: string; valign?: string; bold?: boolean; italic?: boolean; lineH?: number; upper?: boolean }, pad: number) {
  const size = st.size ?? 40;
  const fam = fontName(st.font, t);
  ctx.font = `${st.italic ? "italic " : ""}${st.bold ? (st.font === "@head" ? t.headWeight : 700) : 400} ${size}px '${fam}', system-ui, sans-serif`;
  ctx.fillStyle = color(st.color, t);
  ctx.textBaseline = "alphabetic";
  const isList = /<li/i.test(html);
  const paras = plain(html.replace(/<li[^>]*>/gi, "<li>• ")).split("\n");
  const w = el.w - pad * 2;
  const lines = paras.flatMap((p) => wrap(ctx, st.upper ? p.toUpperCase() : p, isList ? w - size * 0.4 : w));
  const lh = size * (st.lineH ?? 1.3);
  const total = lines.length * lh;
  let y = st.valign === "middle" ? (el.h - total) / 2 : st.valign === "bottom" ? el.h - pad - total : pad;
  for (const l of lines) {
    y += lh;
    if (y - lh > el.h + lh) break;
    const tw = ctx.measureText(l).width;
    const x = st.align === "center" ? (el.w - tw) / 2 : st.align === "right" ? el.w - pad - tw : pad;
    ctx.fillText(l, x, y - (lh - size) / 2 - size * 0.18);
  }
}

async function drawEl(ctx: CanvasRenderingContext2D, el: El, t: Theme) {
  ctx.save();
  ctx.translate(el.x + el.w / 2, el.y + el.h / 2);
  if (el.rot) ctx.rotate((el.rot * Math.PI) / 180);
  ctx.translate(-el.w / 2, -el.h / 2);
  ctx.globalAlpha = el.opacity ?? 1;
  switch (el.kind) {
    case "shape": {
      const p = new Path2D(shapePath(el.shape, el.w, el.h, el.flip));
      ctx.fillStyle = color(el.fill, t, "transparent"); ctx.fill(p);
      if (el.stroke && el.strokeW) { ctx.strokeStyle = color(el.stroke, t); ctx.lineWidth = el.strokeW; ctx.stroke(p); }
      if (el.html) drawText(ctx, el, el.html, t, { align: "center", valign: "middle", color: "@altInk", ...el.style }, 24);
      break;
    }
    case "text":
      if (el.fill) { ctx.fillStyle = color(el.fill, t); ctx.fillRect(0, 0, el.w, el.h); }
      drawText(ctx, el, el.html, t, el.style, el.pad ?? 0);
      break;
    case "image": {
      const img = await loadImg(el.src);
      if (!img) break;
      const s = (el.fit === "contain" ? Math.min : Math.max)(el.w / img.width, el.h / img.height);
      const dw = img.width * s, dh = img.height * s;
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, el.w, el.h); ctx.clip();
      ctx.drawImage(img, (el.w - dw) / 2, (el.h - dh) / 2, dw, dh);
      ctx.restore();
      break;
    }
    case "line":
      ctx.strokeStyle = color(el.stroke, t); ctx.lineWidth = el.strokeW; ctx.lineCap = "round";
      ctx.beginPath();
      if (el.flip) { ctx.moveTo(0, el.h); ctx.lineTo(el.w, 0); } else { ctx.moveTo(0, 0); ctx.lineTo(el.w, el.h); }
      ctx.stroke();
      break;
    case "table": {
      const rows = el.rows.length || 1, cols = Math.max(1, ...el.rows.map((r) => r.length));
      const rh = el.h / rows, cw = el.w / cols, fs = el.size ?? 28;
      el.rows.forEach((r, i) => {
        if (i === 0 && el.header !== false) { ctx.fillStyle = color(el.accent ?? "@a1", t); ctx.fillRect(0, 0, el.w, rh); }
        ctx.fillStyle = `${t.muted}55`; ctx.fillRect(0, (i + 1) * rh - 1.5, el.w, 1.5);
        ctx.font = `${i === 0 ? 600 : 400} ${fs}px '${t.body}', system-ui, sans-serif`;
        ctx.fillStyle = i === 0 && el.header !== false ? "#fff" : t.ink;
        r.forEach((c, j) => ctx.fillText(c, j * cw + 20, i * rh + rh / 2 + fs * 0.35, cw - 30));
      });
      break;
    }
    case "chart": {
      const vals = el.series.flatMap((s) => s.values);
      const max = Math.max(1, ...vals);
      const top = el.title ? 60 : 10, bottom = el.h - 60, left = 80, right = el.w - 10;
      if (el.chart === "pie") {
        const v = (el.series[0]?.values ?? []).map((x) => Math.max(0, x)); const tot = v.reduce((a, b) => a + b, 0) || 1;
        const r = Math.min(el.w, el.h) / 2 - 40; let a = -Math.PI / 2;
        v.forEach((x, i) => { ctx.beginPath(); ctx.arc(el.w / 2, el.h / 2, r, a, a + (x / tot) * Math.PI * 2); ctx.arc(el.w / 2, el.h / 2, r * 0.55, a + (x / tot) * Math.PI * 2, a, true); ctx.closePath(); ctx.fillStyle = seriesColor(t, i); ctx.fill(); a += (x / tot) * Math.PI * 2; });
      } else {
        const n = Math.max(1, el.labels.length), band = (right - left) / n;
        ctx.fillStyle = `${t.muted}66`; ctx.fillRect(left, bottom, right - left, 2);
        el.series.forEach((s, si) => {
          ctx.fillStyle = ctx.strokeStyle = seriesColor(t, si);
          if (el.chart === "bar") {
            const k = el.series.length, gw = band * 0.7, bw = gw / k - 4;
            s.values.forEach((v, i) => { const hh = (Math.max(0, v) / max) * (bottom - top); ctx.fillRect(left + band * i + (band - gw) / 2 + si * (gw / k), bottom - hh, bw, hh); });
          } else {
            ctx.lineWidth = 5; ctx.beginPath();
            s.values.forEach((v, i) => { const x = left + band * (i + 0.5), y = bottom - (Math.max(0, v) / max) * (bottom - top); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
            ctx.stroke();
          }
        });
      }
      break;
    }
  }
  ctx.restore();
}

/** Dibuja una diapositiva a `width` píxeles de ancho. */
export async function renderSlide(slide: Slide, theme: Theme, width: number): Promise<HTMLCanvasElement> {
  const cv = document.createElement("canvas");
  const k = width / SW;
  cv.width = Math.round(width); cv.height = Math.round(SH * k);
  const ctx = cv.getContext("2d")!;
  ctx.scale(k, k);
  ctx.fillStyle = color(slide.bg ?? "@bg", theme, theme.bg);
  ctx.fillRect(0, 0, SW, SH);
  for (const el of slide.els) await drawEl(ctx, el, theme);
  return cv;
}

export async function deckThumb(deck: Deck): Promise<string | undefined> {
  if (typeof document === "undefined" || !deck.slides[0]) return undefined;
  try {
    const th = THEMES[deck.theme] ?? THEMES.gremio;
    // Las fuentes web deben estar cargadas antes de pintar en el lienzo.
    await Promise.all([`${th.headWeight} 40px '${th.head}'`, `700 40px '${th.body}'`, `400 40px '${th.body}'`].map((f) => document.fonts?.load(f).catch(() => undefined)));
    const cv = await renderSlide(deck.slides[0], th, 480);
    return cv.toDataURL("image/jpeg", 0.84);
  } catch { return undefined; }
}
