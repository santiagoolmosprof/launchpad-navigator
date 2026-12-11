/**
 * Presentación a pantalla completa, vista del orador y ventana para el público.
 * La vista del orador y la del público se sincronizan con un BroadcastChannel.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Captions, ChevronLeft, ChevronRight, Eraser, Monitor, MousePointer2, Pause, PenLine, Play, RotateCcw, Timer, X } from "lucide-react";
import { tt } from "@/suite/i18n";
import { DEFAULT_FRAME, frameOf, themeOf, type Deck, type Frame, type Slide } from "../lib/model";
import { MediaSyncContext, SlideStage, buildSteps, type MediaCmd, type MediaSync } from "./SlideView";
import { morphPairs } from "../lib/morph";
import { spokenText } from "../lib/a11y";

const CHANNEL = "clara-show";
type Pos = { i: number; step: number };
type Stroke = { c: string; pts: [number, number][] };
type Ink = Record<string, Stroke[]>;
type Msg = { type: "pos"; pos: Pos; deck?: Deck } | { type: "hello" } | { type: "end" } | { type: "black"; on: boolean }
  | { type: "ink"; ink: Ink } | { type: "laser"; p: [number, number] | null } | { type: "done"; on: boolean } | { type: "media"; cmd: MediaCmd } | { type: "cap"; text: string };
type Tool = "none" | "laser" | "pen";
const INK = ["#E5484D", "#F5C518", "#2F6BC4", "#111111"];

type SR = { lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const SRCtor = (): (new () => SR) | undefined => (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition;
export const captionsSupported = () => typeof window !== "undefined" && !!SRCtor();

/** Subtítulos en directo con el reconocimiento de voz del navegador. */
function useCaptions(on: boolean, onText: (t: string) => void, onFail: (msg: string) => void) {
  const cb = useRef(onText); cb.current = onText;
  const fail = useRef(onFail); fail.current = onFail;
  useEffect(() => {
    if (!on) { cb.current(""); return; }
    const C = SRCtor();
    if (!C) { fail.current(tt("Este navegador no ofrece reconocimiento de voz. Prueba con Chrome, Edge o Safari.")); return; }
    let alive = true, finalText = "";
    const r = new C();
    r.lang = document.documentElement.lang === "en" ? "en-US" : "es-ES";
    r.continuous = true; r.interimResults = true;
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText = `${finalText} ${res[0].transcript}`.trim(); else interim += res[0].transcript;
      }
      // Se muestran las dos últimas líneas aproximadas
      const all = `${finalText} ${interim}`.trim();
      cb.current(all.length > 140 ? `…${all.slice(-140).replace(/^\S*\s/, "")}` : all);
      if (finalText.length > 600) finalText = finalText.slice(-300);
    };
    r.onerror = (e) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { alive = false; fail.current(tt("No hay permiso para usar el micrófono.")); } };
    r.onend = () => { if (alive) { try { r.start(); } catch { /* ya arrancado */ } } };
    try { r.start(); } catch { /* */ }
    return () => { alive = false; r.onend = null; try { r.stop(); } catch { /* */ } cb.current(""); };
  }, [on]);
}

const fmtShort = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function useFit(ref: React.RefObject<HTMLElement | null>, pad = 0, frame: Frame = DEFAULT_FRAME) {
  const [s, setS] = useState(0.5);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); setS(Math.max(0.05, Math.min((r.width - pad) / frame.w, (r.height - pad) / frame.h))); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, pad, frame.w, frame.h]);
  return s;
}

/** Diapositiva actual con su transición de entrada. */
function Stage({ slides, deck, pos, scale, black, ink, laser, tool, inkColor, onInk, onLaser, onLink, done, playMedia }: {
  slides: Slide[]; deck: Deck; pos: Pos; scale: number; black?: "black" | "white" | null;
  ink?: Stroke[]; laser?: [number, number] | null; tool?: Tool; inkColor?: string;
  onInk?: (s: Stroke[]) => void; onLaser?: (p: [number, number] | null) => void; onLink?: (l: string) => void; done?: boolean; playMedia?: boolean;
}) {
  const theme = themeOf(deck);
  const frame = frameOf(deck);
  const SW = frame.w, SH = frame.h;
  const prev = useRef<{ i: number; slide: Slide | null }>({ i: pos.i, slide: null });
  const [outgoing, setOutgoing] = useState<{ slide: Slide; key: number; dir: 1 | -1 } | null>(null);
  const slide = slides[pos.i];
  useLayoutEffect(() => {
    if (prev.current.i !== pos.i && prev.current.slide && slide?.trans?.kind && slide.trans.kind !== "none") {
      setOutgoing({ slide: prev.current.slide, key: Date.now(), dir: pos.i > prev.current.i ? 1 : -1 });
      const t = window.setTimeout(() => setOutgoing(null), (slide.trans.dur ?? 0.6) * 1000 + 50);
      prev.current = { i: pos.i, slide };
      return () => window.clearTimeout(t);
    }
    prev.current = { i: pos.i, slide };
  }, [pos.i, slide]);
  const drawing = useRef<Stroke | null>(null);
  const [live, setLive] = useState<Stroke | null>(null);
  if (!slide) return null;
  const tr = outgoing ? slide.trans : undefined;
  const morph = tr?.kind === "morph" && outgoing ? true : false;
  const matched = new Set(morph && outgoing ? [...morphPairs(outgoing.slide.els, slide.els).values()].map((e) => e.id) : []);
  const footer = (s: Slide) => (deck.footer ? { f: deck.footer, n: deck.slides.findIndex((x) => x.id === s.id) + 1 } : undefined);
  const at = (e: React.PointerEvent): [number, number] => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return [Math.round(((e.clientX - r.left) / r.width) * SW), Math.round(((e.clientY - r.top) / r.height) * SH)]; };
  const strokes = [...(ink ?? []), ...(live ? [live] : [])];
  const overlay = (
    <>
      {strokes.length > 0 && (
        <svg className="cl-ink" viewBox={`0 0 ${SW} ${SH}`} aria-hidden>
          {strokes.map((st, i) => <path key={i} d={`M${st.pts.map((p) => p.join(" ")).join("L")}`} stroke={st.c} />)}
        </svg>
      )}
      {laser && <div className="cl-laser" style={{ left: laser[0], top: laser[1] }} />}
      {(tool === "pen" || tool === "laser") && (
        <div className={`cl-ink-pad is-${tool}`}
          onClick={(e) => { if (tool === "pen") e.stopPropagation(); }}
          onPointerDown={(e) => {
            if (tool !== "pen") return;
            e.stopPropagation();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            drawing.current = { c: inkColor ?? INK[0], pts: [at(e)] };
            setLive(drawing.current);
          }}
          onPointerMove={(e) => {
            if (tool === "laser") { onLaser?.(at(e)); return; }
            const d = drawing.current;
            if (!d) return;
            const p = at(e), q = d.pts[d.pts.length - 1];
            if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 4) return;
            drawing.current = { ...d, pts: [...d.pts, p] };
            setLive(drawing.current);
          }}
          onPointerUp={() => { const d = drawing.current; drawing.current = null; setLive(null); if (d && d.pts.length > 1) onInk?.([...(ink ?? []), d]); }}
          onPointerLeave={() => { if (tool === "laser") onLaser?.(null); }} />
      )}
    </>
  );
  return (
    <div className="cl-show-stage" style={{ width: SW * scale, height: SH * scale, "--cl-dur": `${slide.trans?.dur ?? 0.6}s`, "--cl-dir": outgoing?.dir ?? 1 } as React.CSSProperties}>
      {outgoing && <SlideStage key={`o${outgoing.key}`} slide={morph ? { ...outgoing.slide, els: outgoing.slide.els.filter((e) => !matched.has(e.id)) } : outgoing.slide} theme={theme} scale={scale} className={`cl-tr-out is-${tr?.kind}`} footer={footer(outgoing.slide)} frame={frame} still />}
      <SlideStage key={`s${slide.id}`} slide={slide} theme={theme} scale={scale} step={pos.step} className={tr ? `cl-tr-in is-${tr.kind}` : undefined} footer={footer(slide)} onLink={onLink} frame={frame} live={playMedia}
        morphFrom={morph ? outgoing!.slide.els : undefined} morphDur={slide.trans?.dur ?? 1}>{overlay}</SlideStage>
      {black && <div className={`cl-blank is-${black}`} />}
      {done && <div className="cl-blank is-black cl-done">{tt("Fin de la presentación. Haz clic para salir.")}</div>}
    </div>
  );
}

function useNav(slides: Slide[], start: Pos, loop?: boolean) {
  const [pos, setPos] = useState<Pos>(start);
  const next = useCallback(() => setPos((p) => {
    const s = slides[p.i];
    if (s && p.step < buildSteps(s)) return { i: p.i, step: p.step + 1 };
    return p.i < slides.length - 1 ? { i: p.i + 1, step: 0 } : loop ? { i: 0, step: 0 } : p;
  }), [slides, loop]);
  const prev = useCallback(() => setPos((p) => (p.step > 0 ? { i: p.i, step: p.step - 1 } : p.i > 0 ? { i: p.i - 1, step: buildSteps(slides[p.i - 1]) } : p)), [slides]);
  const go = useCallback((i: number) => setPos({ i: Math.max(0, Math.min(slides.length - 1, i)), step: 0 }), [slides]);
  return { pos, setPos, next, prev, go };
}

const fmtTime = (s: number) => `${Math.floor(s / 60).toString().padStart(2, "0")}:${Math.floor(s % 60).toString().padStart(2, "0")}`;

export function Show({ deck, start, presenter, onExit, rehearse, onRehearsed }: { deck: Deck; start: number; presenter: boolean; onExit: (last: number) => void; rehearse?: boolean; onRehearsed?: (times: Record<string, number>) => void }) {
  const slides = useMemo(() => deck.slides.filter((s) => !s.hidden), [deck.slides]);
  const startIdx = Math.max(0, slides.findIndex((s) => s.id === deck.slides[start]?.id));
  const { pos, next: step, prev: back, go } = useNav(slides, { i: startIdx, step: 0 }, deck.loop);
  const [done, setDone] = useState(false);
  const [tool, setTool] = useState<Tool>("none");
  const [inkColor, setInkColor] = useState(INK[0]);
  const [ink, setInk] = useState<Ink>({});
  const [laser, setLaser] = useState<[number, number] | null>(null);
  const atEnd = pos.i === slides.length - 1 && pos.step >= buildSteps(slides[pos.i] ?? { els: [] } as unknown as Slide);
  const [black, setBlack] = useState<"black" | "white" | null>(null);
  const [mode, setMode] = useState(presenter);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(true);
  const [typed, setTyped] = useState("");
  const [cursor, setCursor] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const [audience, setAudience] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [caption, setCaption] = useState("");
  const [capErr, setCapErr] = useState("");
  useCaptions(capsOn, setCaption, (m) => { setCapErr(m); setCapsOn(false); });
  useEffect(() => { chan.current?.postMessage({ type: "cap", text: caption } satisfies Msg); }, [caption]);
  useEffect(() => { if (!capErr) return; const t = window.setTimeout(() => setCapErr(""), 5000); return () => window.clearTimeout(t); }, [capErr]);
  // Ensayo: tiempo pasado en cada diapositiva
  const times = useRef<Record<string, number>>({});
  const since = useRef(performance.now());
  const [slideClock, setSlideClock] = useState(0);
  const [review, setReview] = useState<Record<string, number> | null>(null);
  const scale = useFit(mainRef, mode ? 24 : 0, frameOf(deck));
  const chan = useRef<BroadcastChannel | null>(null);
  const theme = themeOf(deck);
  // Con la ventana del público abierta, el orador manda en el vídeo y el audio; si no, suenan aquí
  const leader = useMemo<MediaSync>(() => ({ role: "leader", send: (cmd) => chan.current?.postMessage({ type: "media", cmd } satisfies Msg) }), []);
  const doneRef = useRef(false);
  doneRef.current = done;
  const exitRef = useRef<() => void>(() => {});
  const next = useCallback(() => {
    if (atEnd && !deck.loop) { if (doneRef.current) exitRef.current(); else setDone(true); return; }
    step();
  }, [atEnd, deck.loop, step]);
  const prev = useCallback(() => { if (doneRef.current) { setDone(false); return; } back(); }, [back]);
  const onLink = useCallback((l: string) => {
    if (l.startsWith("#slide:")) { const i = slides.findIndex((s) => s.id === l.slice(7)); if (i >= 0) { setDone(false); go(i); } return; }
    window.open(l, "_blank", "noopener,noreferrer");
  }, [slides, go]);
  const lap = useCallback((id: string | undefined) => {
    const now = performance.now();
    if (id) times.current[id] = (times.current[id] ?? 0) + (now - since.current) / 1000;
    since.current = now;
  }, []);
  const exit = useCallback(() => {
    if (rehearse && !review) { lap(slides[pos.i]?.id); setReview({ ...times.current }); return; }
    chan.current?.postMessage({ type: "end" } satisfies Msg);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    onExit(deck.slides.findIndex((s) => s.id === slides[pos.i]?.id));
  }, [onExit, deck.slides, slides, pos.i, rehearse, review, lap]);
  exitRef.current = exit;
  const lastI = useRef(pos.i);
  useEffect(() => { if (lastI.current !== pos.i) { lap(slides[lastI.current]?.id); lastI.current = pos.i; setSlideClock(0); } }, [pos.i, slides, lap]);
  useEffect(() => { if (!rehearse || review) return; const t = window.setInterval(() => setSlideClock((performance.now() - since.current) / 1000), 250); return () => window.clearInterval(t); }, [rehearse, review, pos.i]);

  // Narración grabada: suena al entrar en la diapositiva (no al ensayar)
  const [narrEnd, setNarrEnd] = useState<string | null>(null);
  const narrSlide = slides[pos.i];
  useEffect(() => {
    const n = narrSlide?.narration;
    if (!n || done || rehearse) return;
    const a = new Audio(n.src);
    const id = narrSlide.id;
    a.onended = () => setNarrEnd(id);
    void a.play().catch(() => setNarrEnd(id));
    return () => { a.pause(); };
  }, [narrSlide, done, rehearse]);
  // Avance automático: las animaciones pendientes entran seguidas y luego se espera el tiempo fijado.
  // Con narración y sin tiempo propio, se avanza al acabar de hablar.
  useEffect(() => {
    const s = slides[pos.i];
    if (!s || done || rehearse) return;
    const narrated = !!s.narration && !s.auto;
    if (!s.auto && !narrated) return;
    if (narrated && narrEnd !== s.id) return;
    const t = window.setTimeout(next, pos.step < buildSteps(s) ? 800 : narrated ? 600 : s.auto! * 1000);
    return () => window.clearTimeout(t);
  }, [pos, slides, next, done, narrEnd, rehearse]);
  useEffect(() => { setNarrEnd(null); }, [pos.i]);
  useEffect(() => { chan.current?.postMessage({ type: "ink", ink } satisfies Msg); }, [ink]);
  useEffect(() => { chan.current?.postMessage({ type: "laser", p: laser } satisfies Msg); }, [laser]);
  useEffect(() => { chan.current?.postMessage({ type: "done", on: done } satisfies Msg); }, [done]);
  useEffect(() => { if (tool !== "laser") setLaser(null); }, [tool]);

  useEffect(() => {
    if (!mode) void rootRef.current?.requestFullscreen?.().catch(() => {});
    const onFs = () => { if (!document.fullscreenElement && !mode) exit(); };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const c = new BroadcastChannel(CHANNEL);
    chan.current = c;
    c.onmessage = (e: MessageEvent<Msg>) => { if (e.data.type === "hello") c.postMessage({ type: "pos", pos, deck } satisfies Msg); };
    return () => c.close();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { chan.current?.postMessage({ type: "pos", pos, deck } satisfies Msg); }, [pos, deck]);
  useEffect(() => { chan.current?.postMessage({ type: "black", on: !!black } satisfies Msg); }, [black]);

  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => window.clearInterval(t);
  }, [running]);
  // El cursor se oculta tras dos segundos sin moverse
  useEffect(() => {
    if (!cursor) return;
    const t = window.setTimeout(() => setCursor(false), 2000);
    return () => window.clearTimeout(t);
  }, [cursor, pos]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("textarea, input")) return;
      const k = e.key;
      if (/^\d$/.test(k)) { setTyped((t) => t + k); return; }
      if (k === "Enter" && typed) { go(Number(typed) - 1); setTyped(""); return; }
      setTyped("");
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter", "n", "N"].includes(k)) { e.preventDefault(); setBlack(null); next(); }
      else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace", "p", "P"].includes(k)) { e.preventDefault(); setBlack(null); prev(); }
      else if (k === "Home") go(0);
      else if (k === "End") go(slides.length - 1);
      else if (k === "Escape") { if (tool !== "none") setTool("none"); else exit(); }
      else if (k === "c" || k === "C") setCapsOn((v) => !v);
      else if (k === "l" || k === "L") setTool((t) => (t === "laser" ? "none" : "laser"));
      else if (k === "d" || k === "D") setTool((t) => (t === "pen" ? "none" : "pen"));
      else if (k === "e" || k === "E") { const id = slides[pos.i]?.id; if (id) setInk((m) => ({ ...m, [id]: [] })); }
      else if (k === "b" || k === "B" || k === ".") setBlack((b) => (b === "black" ? null : "black"));
      else if (k === "w" || k === "W" || k === ",") setBlack((b) => (b === "white" ? null : "white"));
    };
    if (review) return;
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [next, prev, go, exit, typed, slides, tool, pos.i, review]);

  // Deslizar el dedo en tabletas
  const touch = useRef<[number, number] | null>(null);
  const onTouchStart = (e: React.TouchEvent) => { touch.current = [e.touches[0].clientX, e.touches[0].clientY]; };
  const onTouchEnd = (e: React.TouchEvent) => {
    const t0 = touch.current; touch.current = null;
    if (!t0) return;
    const dx = e.changedTouches[0].clientX - t0[0];
    if (Math.abs(dx) > 50) { if (dx < 0) next(); else prev(); }
  };

  const openAudience = () => {
    const url = `${location.pathname}?audience=1`;
    const w = window.open(url, "clara-publico", "popup,width=1280,height=720");
    if (!w) return;
    // El vídeo y el audio suenan en la ventana del público, no en la del orador
    setAudience(true);
    setTimeout(() => chan.current?.postMessage({ type: "pos", pos, deck } satisfies Msg), 800);
  };

  const cur = slides[pos.i];
  const upcoming = cur && pos.step < buildSteps(cur) ? cur : slides[pos.i + 1];
  const steps = cur ? buildSteps(cur) : 0;

  const total = Object.values(times.current).reduce((a, b) => a + b, 0) + slideClock;
  const overlays = <>
    {cur && <div className="cl-sr" aria-live="polite" aria-atomic="true">{tt("Diapositiva {0} de {1}", pos.i + 1, slides.length)}. {spokenText(cur)}</div>}
    {caption && <div className="cl-caption" aria-live="polite">{caption}</div>}
    {capErr && <div className="cl-cap-err" role="alert">{capErr}</div>}
    {rehearse && !review && <div className="cl-rehearse" onClick={(e) => e.stopPropagation()}><Timer size={15} /><b>{fmtShort(slideClock)}</b><span>{tt("Total")} {fmtShort(total)}</span><button type="button" onClick={() => { since.current = performance.now(); setSlideClock(0); }}>{tt("Repetir esta")}</button></div>}
    {review && (
      <div className="cl-rehearse-done" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={tt("Ensayo terminado")}>
        <h2>{tt("Ensayo terminado")}</h2>
        <p>{tt("Duración total: {0}", fmtShort(Object.values(review).reduce((a, b) => a + b, 0)))}</p>
        <p className="cl-muted">{tt("¿Guardar estos tiempos como avance automático de cada diapositiva?")}</p>
        <div><button type="button" className="is-primary" onClick={() => { const r: Record<string, number> = {}; for (const [k, v] of Object.entries(review)) if (v >= 1) r[k] = Math.round(v); onRehearsed?.(r); chan.current?.postMessage({ type: "end" } satisfies Msg); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); onExit(deck.slides.findIndex((s) => s.id === slides[pos.i]?.id)); }}>{tt("Guardar los tiempos")}</button>
          <button type="button" onClick={() => { chan.current?.postMessage({ type: "end" } satisfies Msg); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); onExit(deck.slides.findIndex((s) => s.id === slides[pos.i]?.id)); }}>{tt("Descartar")}</button></div>
      </div>
    )}
  </>;
  const capBtn = <button type="button" className={capsOn ? "is-on" : ""} onClick={() => setCapsOn((v) => !v)} title={tt("Subtítulos en directo (C)")} aria-pressed={capsOn}><Captions size={16} /></button>;
  const withSync = (node: React.ReactNode) => (audience ? <MediaSyncContext.Provider value={leader}>{node}</MediaSyncContext.Provider> : node);
  if (!mode) {
    return withSync(
      <div ref={rootRef} className={`cl-show${cursor && tool !== "laser" ? "" : " no-cursor"}`} onMouseMove={() => setCursor(true)} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}
        onClick={(e) => { if (e.clientX < window.innerWidth * 0.18) prev(); else next(); }}>
        <div ref={mainRef} className="cl-show-main"><Stage slides={slides} deck={deck} pos={pos} scale={scale} black={black} done={done} tool={tool} inkColor={inkColor} ink={ink[slides[pos.i]?.id ?? ""]} laser={laser} onLaser={setLaser} onLink={onLink} playMedia onInk={(st) => { const id = slides[pos.i]?.id; if (id) setInk((m) => ({ ...m, [id]: st })); }} /></div>
        <div className={`cl-show-hud${cursor ? " is-on" : ""}`} onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={prev} aria-label={tt("Anterior")}><ChevronLeft size={18} /></button>
          <span>{pos.i + 1} / {slides.length}</span>
          <button type="button" onClick={next} aria-label={tt("Siguiente")}><ChevronRight size={18} /></button>
          <ToolsBar tool={tool} setTool={setTool} color={inkColor} setColor={setInkColor} onErase={() => { const id = slides[pos.i]?.id; if (id) setInk((m) => ({ ...m, [id]: [] })); }} />
          {capBtn}
          {!rehearse && <button type="button" onClick={() => setMode(true)} title={tt("Vista del orador")}><Monitor size={16} /></button>}
          <button type="button" onClick={exit} aria-label={tt("Salir")}><X size={18} /></button>
        </div>
        {typed && <div className="cl-show-goto">{typed}</div>}
        {overlays}
      </div>
    );
  }

  return withSync(
    <div ref={rootRef} className="cl-presenter" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <header className="cl-pr-bar">
        <div className="cl-pr-time">
          <span className="cl-pr-clock">{fmtTime(elapsed)}</span>
          <button type="button" onClick={() => setRunning((r) => !r)} title={running ? tt("Pausar") : tt("Reanudar")}>{running ? <Pause size={15} /> : <Play size={15} />}</button>
          <button type="button" onClick={() => setElapsed(0)} title={tt("Reiniciar el cronómetro")}><RotateCcw size={15} /></button>
          <span className="cl-pr-now">{new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span>
        </div>
        <div className="cl-pr-actions">
          <ToolsBar tool={tool} setTool={setTool} color={inkColor} setColor={setInkColor} onErase={() => { const id = slides[pos.i]?.id; if (id) setInk((m) => ({ ...m, [id]: [] })); }} />
          {capBtn}
          <button type="button" onClick={openAudience}><Monitor size={15} /> {tt("Abrir ventana para el público")}</button>
          <button type="button" onClick={() => { setMode(false); }}>{tt("Pantalla completa")}</button>
          <button type="button" className="is-end" onClick={exit}><X size={15} /> {tt("Terminar")}</button>
        </div>
      </header>
      <div className="cl-pr-body">
        <div className="cl-pr-main" ref={mainRef} onClick={next}>
          {caption && <div className="cl-caption is-inline" aria-live="polite">{caption}</div>}
          <Stage slides={slides} deck={deck} pos={pos} scale={scale} black={black} done={done} tool={tool} inkColor={inkColor} ink={ink[slides[pos.i]?.id ?? ""]} laser={laser} onLaser={setLaser} onLink={onLink} playMedia onInk={(st) => { const id = slides[pos.i]?.id; if (id) setInk((m) => ({ ...m, [id]: st })); }} />
        </div>
        <aside className="cl-pr-side">
          <div className="cl-pr-label">{upcoming === cur ? tt("Siguiente animación") : tt("Siguiente")}</div>
          {upcoming ? <SlideStage still slide={upcoming} theme={theme} scale={0.17 * 1920 / Math.max(frameOf(deck).w, frameOf(deck).h * 16 / 9)} frame={frameOf(deck)} step={upcoming === cur ? pos.step + 1 : 0} className="cl-pr-next" /> : <div className="cl-pr-end">{tt("Fin de la presentación")}</div>}
          <div className="cl-pr-label">{tt("Notas")}</div>
          <div className="cl-pr-notes">{cur?.notes || <span className="cl-muted">{tt("Esta diapositiva no tiene notas.")}</span>}</div>
        </aside>
      </div>
      <footer className="cl-pr-foot">
        <button type="button" onClick={prev}><ChevronLeft size={18} /> {tt("Anterior")}</button>
        <span>{tt("Diapositiva {0} de {1}", pos.i + 1, slides.length)}{steps ? ` · ${tt("animación {0} de {1}", pos.step, steps)}` : ""}</span>
        <button type="button" onClick={next}>{tt("Siguiente")} <ChevronRight size={18} /></button>
      </footer>
    </div>
  );
}

/** Puntero láser, lápiz y borrador. */
function ToolsBar({ tool, setTool, color, setColor, onErase }: { tool: Tool; setTool: (t: Tool) => void; color: string; setColor: (c: string) => void; onErase: () => void }) {
  return (
    <span className="cl-tools">
      <button type="button" className={tool === "laser" ? "is-on" : ""} onClick={() => setTool(tool === "laser" ? "none" : "laser")} title={tt("Puntero láser (L)")}><MousePointer2 size={15} /></button>
      <button type="button" className={tool === "pen" ? "is-on" : ""} onClick={() => setTool(tool === "pen" ? "none" : "pen")} title={tt("Lápiz (D)")}><PenLine size={15} /></button>
      {tool === "pen" && INK.map((c) => <button key={c} type="button" className={`cl-ink-sw${color === c ? " is-on" : ""}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={tt("Color de la tinta")} />)}
      <button type="button" onClick={onErase} title={tt("Borrar dibujos (E)")}><Eraser size={15} /></button>
    </span>
  );
}

/** Ventana para el público: sigue a la vista del orador. */
export function Audience() {
  const [state, setState] = useState<{ deck: Deck; pos: Pos } | null>(null);
  const [black, setBlack] = useState(false);
  const [ink, setInk] = useState<Ink>({});
  const [laser, setLaser] = useState<[number, number] | null>(null);
  const [done, setDone] = useState(false);
  const [caption, setCaption] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const scale = useFit(ref, 0, frameOf(state?.deck));
  const subs = useRef(new Set<(c: MediaCmd) => void>());
  const follower = useMemo<MediaSync>(() => ({ role: "follower", listen: (fn) => { subs.current.add(fn); return () => { subs.current.delete(fn); }; } }), []);
  useEffect(() => {
    const c = new BroadcastChannel(CHANNEL);
    c.onmessage = (e: MessageEvent<Msg>) => {
      const m = e.data;
      if (m.type === "pos") setState((s) => ({ deck: m.deck ?? s!.deck, pos: m.pos }));
      else if (m.type === "black") setBlack(m.on);
      else if (m.type === "ink") setInk(m.ink);
      else if (m.type === "laser") setLaser(m.p);
      else if (m.type === "done") setDone(m.on);
      else if (m.type === "media") subs.current.forEach((fn) => fn(m.cmd));
      else if (m.type === "cap") setCaption(m.text);
      else if (m.type === "end") window.close();
    };
    c.postMessage({ type: "hello" } satisfies Msg);
    return () => c.close();
  }, []);
  const slides = useMemo(() => state?.deck.slides.filter((s) => !s.hidden) ?? [], [state?.deck]);
  return (
    <div className="cl-show" ref={ref} onDoubleClick={() => void ref.current?.requestFullscreen?.().catch(() => {})}>
      <div className="cl-show-main">
        {state ? <MediaSyncContext.Provider value={follower}><Stage slides={slides} deck={state.deck} pos={state.pos} scale={scale} black={black ? "black" : null} ink={ink[slides[state.pos.i]?.id ?? ""]} laser={laser} done={done} playMedia /></MediaSyncContext.Provider> : <p className="cl-show-wait">{tt("Esperando a la vista del orador…")}</p>}
      </div>
      {caption && <div className="cl-caption" aria-live="polite">{caption}</div>}
    </div>
  );
}
