/** Exportación directa a PDF y a vídeo (con las narraciones grabadas). */
import { tt } from "@/suite/i18n";
import { renderSlide } from "./raster";
import { frameOf, plain, themeOf, type Deck } from "./model";

const visible = (d: Deck) => d.slides.map((s, i) => ({ s, n: i + 1 })).filter((x) => !x.s.hidden);

/** PDF con una página por diapositiva (imagen nítida + capa de texto invisible para buscar y copiar). */
export async function exportPdf(deck: Deck, onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const f = frameOf(deck), t = themeOf(deck);
  const list = visible(deck);
  const W = f.w, H = f.h;
  const pdf = new jsPDF({ unit: "px", format: [W, H], orientation: W >= H ? "landscape" : "portrait", hotfixes: ["px_scaling"], compress: true });
  pdf.setProperties({ title: deck.title || tt("Presentación"), creator: "Gremio · Clara" });
  for (let k = 0; k < list.length; k++) {
    const { s, n } = list[k];
    if (k > 0) pdf.addPage([W, H], W >= H ? "landscape" : "portrait");
    const cv = await renderSlide(s, t, Math.min(2400, W * 1.25), deck.footer ? { f: deck.footer, n } : undefined, f);
    pdf.addImage(cv.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, W, H, undefined, "FAST");
    // Texto invisible encima, en el sitio de cada cuadro
    for (const e of s.els) {
      if (!("html" in e) || e.kind === "embed" || !e.html) continue;
      const txt = plain(e.html).trim();
      if (!txt) continue;
      const size = Math.max(8, Math.min(120, ("style" in e && e.style?.size) || 32));
      pdf.setFontSize(size * 0.75);
      pdf.text(pdf.splitTextToSize(txt, Math.max(40, e.w)), e.x, e.y + size, { renderingMode: "invisible", baseline: "alphabetic" } as never);
    }
    // Enlaces a webs
    for (const e of s.els) if (e.link && /^(https?:|mailto:)/.test(e.link)) pdf.link(e.x, e.y, e.w, e.h, { url: e.link });
    onProgress?.(k + 1, list.length);
  }
  return pdf.output("blob");
}

export const videoSupported = () => typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function";
const pickMime = () => ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";

export type VideoOpts = { perSlide: number; useTimings: boolean; narration: boolean; width: number; fps?: number };

/** Duración prevista del vídeo, en segundos. */
export function videoLength(deck: Deck, o: Pick<VideoOpts, "perSlide" | "useTimings" | "narration">) {
  return visible(deck).reduce((sum, { s }) => sum + slideTime(s, o), 0);
}
function slideTime(s: Deck["slides"][number], o: Pick<VideoOpts, "perSlide" | "useTimings" | "narration">) {
  const base = o.useTimings && s.auto ? s.auto : o.perSlide;
  return Math.max(base, o.narration && s.narration ? s.narration.dur + 0.6 : 0);
}

/**
 * Graba la presentación como vídeo en tiempo real (las diapositivas con sus transiciones de fundido y
 * las narraciones). Devuelve el archivo y su extensión. `signal` permite cancelar.
 */
export async function exportVideo(deck: Deck, o: VideoOpts, onProgress: (sec: number, total: number) => void, signal: AbortSignal): Promise<{ blob: Blob; ext: string }> {
  const f = frameOf(deck), t = themeOf(deck);
  const list = visible(deck);
  if (!list.length) throw new Error(tt("No hay diapositivas visibles."));
  const W = Math.round(o.width / 2) * 2, H = Math.round((o.width * f.h) / f.w / 2) * 2;
  const frames: HTMLCanvasElement[] = [];
  for (const { s, n } of list) frames.push(await renderSlide(s, t, W, deck.footer ? { f: deck.footer, n } : undefined, f));
  const times = list.map(({ s }) => slideTime(s, o));
  const starts = times.map((_, i) => times.slice(0, i).reduce((a, b) => a + b, 0));
  const total = starts[starts.length - 1] + times[times.length - 1];

  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  ctx.drawImage(frames[0], 0, 0, W, H);
  const fps = o.fps ?? 30;
  const stream = cv.captureStream(fps);

  // Audio: las narraciones se programan en su momento sobre una sola pista
  const ac = new AudioContext();
  const dest = ac.createMediaStreamDestination();
  const bufs = await Promise.all(list.map(async ({ s }) => {
    if (!o.narration || !s.narration) return null;
    try { const ab = await (await fetch(s.narration.src)).arrayBuffer(); return await ac.decodeAudioData(ab); } catch { return null; }
  }));
  const hasAudio = bufs.some(Boolean);
  if (hasAudio) dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));

  const mime = pickMime();
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: Math.round(W * H * fps * 0.12) });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise<void>((res) => { rec.onstop = () => res(); });

  await ac.resume();
  rec.start(1000);
  const t0 = performance.now();
  const a0 = ac.currentTime + 0.05;
  bufs.forEach((b, i) => { if (!b) return; const src = ac.createBufferSource(); src.buffer = b; src.connect(dest); src.start(a0 + starts[i] + 0.3); });

  await new Promise<void>((resolve) => {
    const tick = () => {
      const sec = (performance.now() - t0) / 1000;
      if (signal.aborted || sec >= total) { window.clearInterval(id); resolve(); return; }
      let i = starts.length - 1;
      while (i > 0 && starts[i] > sec) i--;
      const fade = list[i].s.trans && list[i].s.trans!.kind !== "none" ? Math.min(1, list[i].s.trans!.dur ?? 0.6) : 0;
      const into = sec - starts[i];
      ctx.globalAlpha = 1;
      if (i > 0 && fade > 0 && into < fade) {
        ctx.drawImage(frames[i - 1], 0, 0, W, H);
        ctx.globalAlpha = into / fade;
      }
      ctx.drawImage(frames[i], 0, 0, W, H);
      ctx.globalAlpha = 1;
      onProgress(sec, total);
    };
    const id = window.setInterval(tick, 1000 / fps);
    tick();
  });
  rec.stop();
  await stopped;
  stream.getTracks().forEach((tr) => tr.stop());
  void ac.close();
  if (signal.aborted) throw new DOMException("cancelado", "AbortError");
  const type = rec.mimeType || mime || "video/webm";
  return { blob: new Blob(chunks, { type: type.split(";")[0] }), ext: type.includes("mp4") ? "mp4" : "webm" };
}
