/**
 * Presentación a pantalla completa, vista del orador y ventana para el público.
 * La vista del orador y la del público se sincronizan con un BroadcastChannel.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Monitor, Pause, Play, RotateCcw, X } from "lucide-react";
import { tt } from "@/suite/i18n";
import { SH, SW, THEMES, type Deck, type Slide } from "../lib/model";
import { SlideStage, buildSteps } from "./SlideView";

const CHANNEL = "clara-show";
type Pos = { i: number; step: number };
type Msg = { type: "pos"; pos: Pos; deck?: Deck } | { type: "hello" } | { type: "end" } | { type: "black"; on: boolean };

function useFit(ref: React.RefObject<HTMLElement | null>, pad = 0) {
  const [s, setS] = useState(0.5);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); setS(Math.max(0.05, Math.min((r.width - pad) / SW, (r.height - pad) / SH))); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, pad]);
  return s;
}

/** Diapositiva actual con su transición de entrada. */
function Stage({ slides, deck, pos, scale, black }: { slides: Slide[]; deck: Deck; pos: Pos; scale: number; black?: "black" | "white" | null }) {
  const theme = THEMES[deck.theme] ?? THEMES.gremio;
  const prev = useRef<{ i: number; slide: Slide | null }>({ i: pos.i, slide: null });
  const [outgoing, setOutgoing] = useState<{ slide: Slide; key: number; dir: 1 | -1 } | null>(null);
  const slide = slides[pos.i];
  useEffect(() => {
    if (prev.current.i !== pos.i && prev.current.slide && slide?.trans?.kind && slide.trans.kind !== "none") {
      setOutgoing({ slide: prev.current.slide, key: Date.now(), dir: pos.i > prev.current.i ? 1 : -1 });
      const t = window.setTimeout(() => setOutgoing(null), (slide.trans.dur ?? 0.6) * 1000 + 50);
      prev.current = { i: pos.i, slide };
      return () => window.clearTimeout(t);
    }
    prev.current = { i: pos.i, slide };
  }, [pos.i, slide]);
  if (!slide) return null;
  const tr = outgoing ? slide.trans : undefined;
  return (
    <div className="cl-show-stage" style={{ width: SW * scale, height: SH * scale, "--cl-dur": `${slide.trans?.dur ?? 0.6}s`, "--cl-dir": outgoing?.dir ?? 1 } as React.CSSProperties}>
      {outgoing && <SlideStage key={`o${outgoing.key}`} slide={outgoing.slide} theme={theme} scale={scale} className={`cl-tr-out is-${tr?.kind}`} />}
      <SlideStage key={`s${slide.id}`} slide={slide} theme={theme} scale={scale} step={pos.step} className={tr ? `cl-tr-in is-${tr.kind}` : undefined} />
      {black && <div className={`cl-blank is-${black}`} />}
    </div>
  );
}

function useNav(slides: Slide[], start: Pos) {
  const [pos, setPos] = useState<Pos>(start);
  const next = useCallback(() => setPos((p) => {
    const s = slides[p.i];
    if (s && p.step < buildSteps(s)) return { i: p.i, step: p.step + 1 };
    return p.i < slides.length - 1 ? { i: p.i + 1, step: 0 } : p;
  }), [slides]);
  const prev = useCallback(() => setPos((p) => (p.step > 0 ? { i: p.i, step: p.step - 1 } : p.i > 0 ? { i: p.i - 1, step: buildSteps(slides[p.i - 1]) } : p)), [slides]);
  const go = useCallback((i: number) => setPos({ i: Math.max(0, Math.min(slides.length - 1, i)), step: 0 }), [slides]);
  return { pos, setPos, next, prev, go };
}

const fmtTime = (s: number) => `${Math.floor(s / 60).toString().padStart(2, "0")}:${Math.floor(s % 60).toString().padStart(2, "0")}`;

export function Show({ deck, start, presenter, onExit }: { deck: Deck; start: number; presenter: boolean; onExit: (last: number) => void }) {
  const slides = useMemo(() => deck.slides.filter((s) => !s.hidden), [deck.slides]);
  const startIdx = Math.max(0, slides.findIndex((s) => s.id === deck.slides[start]?.id));
  const { pos, next, prev, go } = useNav(slides, { i: startIdx, step: 0 });
  const [black, setBlack] = useState<"black" | "white" | null>(null);
  const [mode, setMode] = useState(presenter);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(true);
  const [typed, setTyped] = useState("");
  const [cursor, setCursor] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const scale = useFit(mainRef, mode ? 24 : 0);
  const chan = useRef<BroadcastChannel | null>(null);
  const theme = THEMES[deck.theme] ?? THEMES.gremio;
  const exit = useCallback(() => {
    chan.current?.postMessage({ type: "end" } satisfies Msg);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    onExit(deck.slides.findIndex((s) => s.id === slides[pos.i]?.id));
  }, [onExit, deck.slides, slides, pos.i]);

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
      else if (k === "Escape") exit();
      else if (k === "b" || k === "B" || k === ".") setBlack((b) => (b === "black" ? null : "black"));
      else if (k === "w" || k === "W" || k === ",") setBlack((b) => (b === "white" ? null : "white"));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [next, prev, go, exit, typed, slides.length]);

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
    setTimeout(() => chan.current?.postMessage({ type: "pos", pos, deck } satisfies Msg), 800);
  };

  const cur = slides[pos.i];
  const upcoming = cur && pos.step < buildSteps(cur) ? cur : slides[pos.i + 1];
  const steps = cur ? buildSteps(cur) : 0;

  if (!mode) {
    return (
      <div ref={rootRef} className={`cl-show${cursor ? "" : " no-cursor"}`} onMouseMove={() => setCursor(true)} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}
        onClick={(e) => { if (e.clientX < window.innerWidth * 0.18) prev(); else next(); }}>
        <div ref={mainRef} className="cl-show-main"><Stage slides={slides} deck={deck} pos={pos} scale={scale} black={black} /></div>
        <div className={`cl-show-hud${cursor ? " is-on" : ""}`} onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={prev} aria-label={tt("Anterior")}><ChevronLeft size={18} /></button>
          <span>{pos.i + 1} / {slides.length}</span>
          <button type="button" onClick={next} aria-label={tt("Siguiente")}><ChevronRight size={18} /></button>
          <button type="button" onClick={() => setMode(true)} title={tt("Vista del orador")}><Monitor size={16} /></button>
          <button type="button" onClick={exit} aria-label={tt("Salir")}><X size={18} /></button>
        </div>
        {typed && <div className="cl-show-goto">{typed}</div>}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="cl-presenter" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <header className="cl-pr-bar">
        <div className="cl-pr-time">
          <span className="cl-pr-clock">{fmtTime(elapsed)}</span>
          <button type="button" onClick={() => setRunning((r) => !r)} title={running ? tt("Pausar") : tt("Reanudar")}>{running ? <Pause size={15} /> : <Play size={15} />}</button>
          <button type="button" onClick={() => setElapsed(0)} title={tt("Reiniciar el cronómetro")}><RotateCcw size={15} /></button>
          <span className="cl-pr-now">{new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span>
        </div>
        <div className="cl-pr-actions">
          <button type="button" onClick={openAudience}><Monitor size={15} /> {tt("Abrir ventana para el público")}</button>
          <button type="button" onClick={() => { setMode(false); }}>{tt("Pantalla completa")}</button>
          <button type="button" className="is-end" onClick={exit}><X size={15} /> {tt("Terminar")}</button>
        </div>
      </header>
      <div className="cl-pr-body">
        <div className="cl-pr-main" ref={mainRef} onClick={next}>
          <Stage slides={slides} deck={deck} pos={pos} scale={scale} black={black} />
        </div>
        <aside className="cl-pr-side">
          <div className="cl-pr-label">{upcoming === cur ? tt("Siguiente animación") : tt("Siguiente")}</div>
          {upcoming ? <SlideStage slide={upcoming} theme={theme} scale={0.17} step={upcoming === cur ? pos.step + 1 : 0} className="cl-pr-next" /> : <div className="cl-pr-end">{tt("Fin de la presentación")}</div>}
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

/** Ventana para el público: sigue a la vista del orador. */
export function Audience() {
  const [state, setState] = useState<{ deck: Deck; pos: Pos } | null>(null);
  const [black, setBlack] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const scale = useFit(ref);
  useEffect(() => {
    const c = new BroadcastChannel(CHANNEL);
    c.onmessage = (e: MessageEvent<Msg>) => {
      const m = e.data;
      if (m.type === "pos") setState((s) => ({ deck: m.deck ?? s!.deck, pos: m.pos }));
      else if (m.type === "black") setBlack(m.on);
      else if (m.type === "end") window.close();
    };
    c.postMessage({ type: "hello" } satisfies Msg);
    return () => c.close();
  }, []);
  const slides = useMemo(() => state?.deck.slides.filter((s) => !s.hidden) ?? [], [state?.deck]);
  return (
    <div className="cl-show" ref={ref} onDoubleClick={() => void ref.current?.requestFullscreen?.().catch(() => {})}>
      <div className="cl-show-main">
        {state ? <Stage slides={slides} deck={state.deck} pos={state.pos} scale={scale} black={black ? "black" : null} /> : <p className="cl-show-wait">{tt("Esperando a la vista del orador…")}</p>}
      </div>
    </div>
  );
}
