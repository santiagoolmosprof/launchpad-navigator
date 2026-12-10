/** Dibujo de una diapositiva en un lienzo (miniaturas de los recientes y exportar a PNG). */
import { DEFAULT_FRAME, bgOf, color, fontName, frameOf, plain, underOf, type Deck, type El, type Frame, type Slide, type Theme, themeOf } from "./model";
import { registerFonts } from "./fonts";
import { shapePath } from "./geom";
import { seriesColor } from "./chart";
import { footerDate, footerOn, imgFilter, type FooterInfo } from "../components/SlideView";
import { layoutBg } from "./model";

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

type Run = { text: string; b: boolean; i: boolean; u: boolean; s: boolean; c?: string };
type Block = { runs: Run[]; bullet?: string; align?: string };

/** Párrafos y tramos con formato a partir del HTML de un texto. */
function blocksOf(html: string): Block[] {
  if (typeof DOMParser === "undefined") return plain(html).split("\n").map((t) => ({ runs: [{ text: t, b: false, i: false, u: false, s: false }] }));
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const out: Block[] = [];
  let cur: Block | null = null;
  const open = (b: Block) => { cur = b; out.push(b); };
  const walk = (n: Node, f: Omit<Run, "text">, list?: { ordered: boolean; n: number }) => {
    if (n.nodeType === 3) { if (!cur) open({ runs: [] }); cur!.runs.push({ ...f, text: (n.textContent ?? "").replace(/\s+/g, " ") }); return; }
    if (n.nodeType !== 1) return;
    const el = n as HTMLElement, tag = el.tagName;
    if (tag === "BR") { open({ runs: [], bullet: cur?.bullet ? " " : undefined }); return; }
    const g = { ...f };
    if (tag === "B" || tag === "STRONG" || /bold|[6-9]00/.test(el.style?.fontWeight ?? "")) g.b = true;
    if (tag === "I" || tag === "EM" || el.style?.fontStyle === "italic") g.i = true;
    if (tag === "U" || tag === "A" || /underline/.test(el.style?.textDecoration ?? "")) g.u = true;
    if (tag === "S" || tag === "STRIKE" || /line-through/.test(el.style?.textDecoration ?? "")) g.s = true;
    const c = el.style?.color || el.getAttribute("color"); if (c) g.c = c;
    if (tag === "UL" || tag === "OL") { const l = { ordered: tag === "OL", n: 0 }; el.childNodes.forEach((k) => walk(k, g, l)); cur = null; return; }
    if (tag === "P" || tag === "DIV" || tag === "LI") {
      const bullet = tag === "LI" && list ? (list.ordered ? `${++list.n}.` : "•") : undefined;
      open({ runs: [], bullet, align: el.style?.textAlign || undefined });
      el.childNodes.forEach((k) => walk(k, g, list));
      cur = null;
      return;
    }
    el.childNodes.forEach((k) => walk(k, g, list));
  };
  doc.body.childNodes.forEach((k) => walk(k, { b: false, i: false, u: false, s: false }));
  return out.length ? out : [{ runs: [] }];
}

function drawText(ctx: CanvasRenderingContext2D, el: El, html: string, t: Theme, st: { font?: string; size?: number; color?: string; align?: string; valign?: string; bold?: boolean; italic?: boolean; lineH?: number; upper?: boolean }, pad: number) {
  const size = st.size ?? 40;
  const fam = fontName(st.font, t);
  const base = color(st.color, t);
  const font = (r: Run) => `${r.i || st.italic ? "italic " : ""}${r.b || st.bold ? (st.font === "@head" && !r.b ? t.headWeight : 700) : 400} ${size}px '${fam}', system-ui, sans-serif`;
  ctx.textBaseline = "alphabetic";
  const w = el.w - pad * 2;
  type Piece = Run & { w: number };
  const lines: { pieces: Piece[]; width: number; bullet?: string; indent: number; align: string }[] = [];
  for (const b of blocksOf(html)) {
    const indent = b.bullet ? size * 1.1 : 0;
    let line: Piece[] = [], lw = 0, first = true;
    const push = () => { lines.push({ pieces: line, width: lw, bullet: first ? b.bullet : undefined, indent, align: b.align ?? st.align ?? "left" }); line = []; lw = 0; first = false; };
    for (const r of b.runs) {
      ctx.font = font(r);
      const txt = st.upper ? r.text.toUpperCase() : r.text;
      for (const tok of txt.split(/(\s+)/)) {
        if (!tok) continue;
        const tw = ctx.measureText(tok).width;
        if (lw + tw > w - indent && line.length && tok.trim()) push();
        if (!line.length && !tok.trim()) continue;
        line.push({ ...r, text: tok, w: tw }); lw += tw;
      }
    }
    push();
  }
  const lh = size * (st.lineH ?? 1.3);
  const total = lines.length * lh;
  let y = st.valign === "middle" ? (el.h - total) / 2 : st.valign === "bottom" ? el.h - pad - total : pad;
  for (const l of lines) {
    y += lh;
    if (y - lh > el.h + lh) break;
    const by = y - (lh - size) / 2 - size * 0.18;
    let x = l.align === "center" ? (el.w - l.width - l.indent) / 2 + l.indent : l.align === "right" ? el.w - pad - l.width : pad + l.indent;
    if (l.bullet && l.bullet.trim()) { ctx.font = font({ text: "", b: false, i: false, u: false, s: false }); ctx.fillStyle = base; ctx.fillText(l.bullet, x - l.indent, by); }
    for (const p of l.pieces) {
      ctx.font = font(p);
      ctx.fillStyle = p.c ?? base;
      ctx.fillText(p.text, x, by);
      if (p.u || p.s) { ctx.fillRect(x, p.u ? by + size * 0.1 : by - size * 0.3, p.w, Math.max(1.5, size / 16)); }
      x += p.w;
    }
  }
}

async function drawEl(ctx: CanvasRenderingContext2D, el: El, t: Theme) {
  ctx.save();
  ctx.translate(el.x + el.w / 2, el.y + el.h / 2);
  if (el.rot) ctx.rotate((el.rot * Math.PI) / 180);
  ctx.translate(-el.w / 2, -el.h / 2);
  ctx.globalAlpha = el.opacity ?? 1;
  if (el.shadow) { ctx.shadowColor = "rgba(0,0,0,0.28)"; ctx.shadowBlur = 22; ctx.shadowOffsetY = 14; }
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
      const f = imgFilter(el);
      if (f) ctx.filter = f;
      ctx.save(); ctx.beginPath();
      if (el.radius) ctx.roundRect(0, 0, el.w, el.h, el.radius); else ctx.rect(0, 0, el.w, el.h);
      ctx.clip();
      if (el.crop) {
        const c = el.crop;
        ctx.drawImage(img, img.width * c.l, img.height * c.t, img.width * (1 - c.l - c.r), img.height * (1 - c.t - c.b), 0, 0, el.w, el.h);
      } else {
        const s = (el.fit === "contain" ? Math.min : Math.max)(el.w / img.width, el.h / img.height);
        const dw = img.width * s, dh = img.height * s;
        ctx.drawImage(img, (el.w - dw) / 2, (el.h - dh) / 2, dw, dh);
      }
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
    case "media": {
      if (el.media === "video") {
        const img = el.poster ? await loadImg(el.poster) : null;
        ctx.fillStyle = "#111"; ctx.fillRect(0, 0, el.w, el.h);
        if (img) { const k = Math.max(el.w / img.width, el.h / img.height); ctx.drawImage(img, (el.w - img.width * k) / 2, (el.h - img.height * k) / 2, img.width * k, img.height * k); }
        const r = Math.max(20, Math.min(80, Math.min(el.w, el.h) * 0.11));
        ctx.shadowColor = "transparent";
        ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.beginPath(); ctx.arc(el.w / 2, el.h / 2, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(el.w / 2 - r * 0.3, el.h / 2 - r * 0.45); ctx.lineTo(el.w / 2 + r * 0.5, el.h / 2); ctx.lineTo(el.w / 2 - r * 0.3, el.h / 2 + r * 0.45); ctx.closePath(); ctx.fill();
      } else {
        const r = Math.min(el.w, el.h) / 2;
        ctx.fillStyle = t.a[0]; ctx.beginPath(); ctx.arc(el.w / 2, el.h / 2, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = t.bg; ctx.font = `${Math.round(r)}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("♪", el.w / 2, el.h / 2 + r * 0.05);
      }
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
export async function renderSlide(slide: Slide, theme: Theme, width: number, footer?: FooterInfo, frame: Frame = DEFAULT_FRAME): Promise<HTMLCanvasElement> {
  const SW = frame.w, SH = frame.h;
  const cv = document.createElement("canvas");
  const k = width / SW;
  cv.width = Math.round(width); cv.height = Math.round(SH * k);
  const ctx = cv.getContext("2d")!;
  ctx.scale(k, k);
  ctx.fillStyle = color(bgOf(slide, frame), theme, theme.bg);
  ctx.fillRect(0, 0, SW, SH);
  for (const el of [...underOf(slide, frame), ...slide.els]) await drawEl(ctx, el, theme);
  if (footer && footerOn(footer, slide)) {
    const dark = (slide.bg ?? layoutBg(slide.layout)) === "@alt";
    ctx.font = `400 22px '${theme.body}', system-ui, sans-serif`;
    ctx.fillStyle = dark ? theme.altInk : theme.muted;
    ctx.globalAlpha = dark ? 0.75 : 1;
    const y = SH - 34 - 5;
    if (footer.f.date) { ctx.textAlign = "left"; ctx.fillText(footerDate(), 80, y); }
    if (footer.f.text) { ctx.textAlign = "center"; ctx.fillText(footer.f.text, SW / 2, y); }
    if (footer.f.number) { ctx.textAlign = "right"; ctx.fillText(String(footer.n), SW - 80, y); }
  }
  return cv;
}

export async function deckThumb(deck: Deck): Promise<string | undefined> {
  if (typeof document === "undefined" || !deck.slides[0]) return undefined;
  try {
    const th = themeOf(deck);
    const frame = frameOf(deck);
    await registerFonts(deck.fonts);
    // Las fuentes web deben estar cargadas antes de pintar en el lienzo.
    await Promise.all([`${th.headWeight} 40px '${th.head}'`, `700 40px '${th.body}'`, `400 40px '${th.body}'`].map((f) => document.fonts?.load(f).catch(() => undefined)));
    const cv = await renderSlide(deck.slides[0], th, frame.w >= frame.h ? 480 : 300, deck.footer ? { f: deck.footer, n: 1 } : undefined, frame);
    return cv.toDataURL("image/jpeg", 0.84);
  } catch { return undefined; }
}
