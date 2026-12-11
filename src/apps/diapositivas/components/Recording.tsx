/** Exportar a vídeo y grabar la narración de cada diapositiva. */
import { useEffect, useRef, useState } from "react";
import { Mic, Pause, Play, Square, Trash2 } from "lucide-react";
import { tt } from "@/suite/i18n";
import { exportVideo, videoLength, videoSupported } from "../lib/export";
import { frameOf, type Deck, type Slide, type Theme } from "../lib/model";
import { SlideStage } from "./SlideView";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function VideoDialog({ deck, onClose, onDone }: { deck: Deck; onClose: () => void; onDone: (b: Blob, ext: string) => void }) {
  const [perSlide, setPerSlide] = useState(5);
  const [useTimings, setUseTimings] = useState(true);
  const [narration, setNarration] = useState(true);
  const [width, setWidth] = useState(1920);
  const [prog, setProg] = useState<[number, number] | null>(null);
  const [err, setErr] = useState("");
  const abort = useRef<AbortController | null>(null);
  const hasNarr = deck.slides.some((s) => s.narration && !s.hidden);
  const hasTimes = deck.slides.some((s) => s.auto && !s.hidden);
  const len = videoLength(deck, { perSlide, useTimings, narration });
  useEffect(() => () => abort.current?.abort(), []);
  const start = async () => {
    setErr("");
    abort.current = new AbortController();
    setProg([0, len]);
    try {
      const { blob, ext } = await exportVideo(deck, { perSlide, useTimings, narration, width }, (a, b) => setProg([a, b]), abort.current.signal);
      onDone(blob, ext);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setErr((e as Error).message);
      setProg(null);
    }
  };
  return (
    <div className="cl-modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget && !prog) onClose(); }}>
      <div className="cl-modal cl-video-dlg" role="dialog" aria-label={tt("Exportar a vídeo")}>
        <header><h2>{tt("Exportar a vídeo")}</h2><button type="button" className="cl-x" onClick={() => { abort.current?.abort(); onClose(); }} aria-label={tt("Cerrar")}>×</button></header>
        {!videoSupported() ? <p className="cl-hint is-warn">{tt("Este navegador no puede grabar vídeo. Prueba con Chrome, Edge, Firefox o Safari reciente.")}</p> : <>
          <label className="cl-field"><span>{tt("Segundos por diapositiva")}</span><input className="st-input" type="number" min={1} max={120} value={perSlide} disabled={!!prog} onChange={(e) => setPerSlide(Math.max(1, Math.min(120, Number(e.target.value) || 5)))} /></label>
          <label className="cl-check"><input type="checkbox" checked={useTimings} disabled={!hasTimes || !!prog} onChange={(e) => setUseTimings(e.target.checked)} /> {tt("Usar los tiempos de avance automático o ensayados")}</label>
          <label className="cl-check"><input type="checkbox" checked={narration} disabled={!hasNarr || !!prog} onChange={(e) => setNarration(e.target.checked)} /> {hasNarr ? tt("Incluir la narración grabada") : tt("Incluir la narración (no hay ninguna grabada)")}</label>
          <label className="cl-field"><span>{tt("Calidad")}</span>
            <select className="st-input" value={width} disabled={!!prog} onChange={(e) => setWidth(Number(e.target.value))}>
              <option value={1280}>720p</option><option value={1920}>1080p</option><option value={3840}>4K</option>
            </select></label>
          <p className="cl-hint">{tt("Duración: {0}. El vídeo se graba en tiempo real, así que tarda lo mismo que dura. Las transiciones se convierten en fundidos; las animaciones y los vídeos insertados salen en su estado final.", mmss(len))}</p>
          {err && <p className="cl-hint is-warn">{err}</p>}
          {prog ? <>
            <div className="cl-progress" role="progressbar" aria-valuemin={0} aria-valuemax={Math.round(prog[1])} aria-valuenow={Math.round(prog[0])}><span style={{ width: `${Math.min(100, (prog[0] / Math.max(1, prog[1])) * 100)}%` }} /></div>
            <div className="cl-row"><span className="cl-hint">{mmss(prog[0])} / {mmss(prog[1])}</span><button type="button" className="st-action" onClick={() => abort.current?.abort()}>{tt("Cancelar")}</button></div>
          </> : <div className="cl-row"><button type="button" className="st-action is-primary" onClick={() => void start()}>{tt("Grabar el vídeo")}</button></div>}
        </>}
      </div>
    </div>
  );
}

/** Grabación de la narración diapositiva a diapositiva, viendo la diapositiva y las notas. */
export function NarrationDialog({ deck, theme, start, onSave, onClose }: { deck: Deck; theme: Theme; start: number; onSave: (slideId: string, n: Slide["narration"]) => void; onClose: () => void }) {
  const [i, setI] = useState(start);
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [clock, setClock] = useState(0);
  const [err, setErr] = useState("");
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const t0 = useRef(0);
  const stream = useRef<MediaStream | null>(null);
  const s = deck.slides[i];
  const f = frameOf(deck);
  useEffect(() => { if (!rec) return; const t = window.setInterval(() => setClock((performance.now() - t0.current) / 1000), 200); return () => window.clearInterval(t); }, [rec]);
  useEffect(() => () => { stream.current?.getTracks().forEach((t) => t.stop()); audio.current?.pause(); }, []);
  useEffect(() => { audio.current?.pause(); setPlaying(false); }, [i]);
  const record = async () => {
    setErr("");
    try {
      stream.current ??= await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
      const r = new MediaRecorder(stream.current, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      const id = s.id;
      r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      r.onstop = () => {
        const dur = (performance.now() - t0.current) / 1000;
        const blob = new Blob(chunks, { type: (r.mimeType || mime || "audio/webm").split(";")[0] });
        const fr = new FileReader();
        fr.onload = () => onSave(id, { src: String(fr.result), mime: blob.type, dur: Math.round(dur * 10) / 10 });
        fr.readAsDataURL(blob);
      };
      t0.current = performance.now();
      setClock(0);
      r.start();
      setRec(r);
    } catch (e) {
      setErr((e as Error).name === "NotAllowedError" ? tt("Clara no tiene permiso para usar el micrófono. Actívalo en los ajustes del navegador.") : (e as Error).message);
    }
  };
  const stop = (go?: number) => { rec?.stop(); setRec(null); if (go !== undefined && go < deck.slides.length) setI(go); };
  const play = () => {
    if (!s.narration) return;
    if (playing) { audio.current?.pause(); setPlaying(false); return; }
    audio.current?.pause();
    const a = new Audio(s.narration.src);
    audio.current = a;
    a.onended = () => setPlaying(false);
    void a.play().then(() => setPlaying(true), () => setPlaying(false));
  };
  const total = deck.slides.reduce((n, x) => n + (x.narration?.dur ?? 0), 0);
  return (
    <div className="cl-modal-back">
      <div className="cl-modal cl-narr-dlg" role="dialog" aria-label={tt("Grabar narración")}>
        <header><h2>{tt("Grabar narración")}</h2><button type="button" className="cl-x" disabled={!!rec} onClick={onClose} aria-label={tt("Cerrar")}>×</button></header>
        <div className="cl-narr-body">
          <div className="cl-narr-stage" style={{ width: Math.round(f.w * Math.min(520 / f.w, 320 / f.h)), height: Math.round(f.h * Math.min(520 / f.w, 320 / f.h)) }}><SlideStage slide={s} theme={theme} frame={f} scale={Math.min(520 / f.w, 320 / f.h)} still footer={deck.footer ? { f: deck.footer, n: i + 1 } : undefined} /></div>
          <div className="cl-narr-side">
            <p className="cl-hint">{tt("Diapositiva {0} de {1}", i + 1, deck.slides.length)}{s.narration ? ` · ${tt("narración de {0}", mmss(s.narration.dur))}` : ""}</p>
            <div className="cl-narr-notes">{s.notes?.trim() || <span className="cl-hint">{tt("Sin notas del orador.")}</span>}</div>
          </div>
        </div>
        {err && <p className="cl-hint is-warn">{err}</p>}
        <div className="cl-row cl-narr-bar">
          <button type="button" className="st-action" disabled={!!rec || i === 0} onClick={() => setI(i - 1)}>← {tt("Anterior")}</button>
          {rec ? <>
            <span className="cl-narr-rec" aria-live="polite">● {mmss(clock)}</span>
            <button type="button" className="st-action" onClick={() => stop()}><Square size={13} /> {tt("Parar")}</button>
            <button type="button" className="st-action is-primary" disabled={i >= deck.slides.length - 1} onClick={() => stop(i + 1)}>{tt("Parar y siguiente")} →</button>
          </> : <>
            <button type="button" className="st-action is-primary" onClick={() => void record()}><Mic size={13} /> {s.narration ? tt("Volver a grabar") : tt("Grabar")}</button>
            <button type="button" className="st-action" disabled={!s.narration} onClick={play}>{playing ? <Pause size={13} /> : <Play size={13} />} {tt("Escuchar")}</button>
            <button type="button" className="st-action" disabled={!s.narration} onClick={() => onSave(s.id, undefined)}><Trash2 size={13} /> {tt("Borrar")}</button>
            <button type="button" className="st-action" disabled={i >= deck.slides.length - 1} onClick={() => setI(i + 1)}>{tt("Siguiente")} →</button>
          </>}
        </div>
        <p className="cl-hint">{tt("Total grabado: {0}. Al presentar, la narración suena al entrar en cada diapositiva y marca su tiempo; también se incluye al exportar a vídeo.", mmss(total))}</p>
      </div>
    </div>
  );
}
