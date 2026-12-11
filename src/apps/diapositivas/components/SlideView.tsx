/** Dibujo de una diapositiva y de sus elementos (lienzo, miniaturas, presentación e impresión). */
import { createContext, memo, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { EASE, keyframes, play, stateAt, stepsOf, timeline } from "../lib/anim";
import { morphPairs } from "../lib/morph";
import { Music, Pause, Play } from "lucide-react";
import { DEFAULT_FRAME, bgOf, color, fontCss, layoutBg, underOf, type Border, type El, type Footer, type Grad, type TableEl, type Frame, type ImageEl, type MediaEl, type Slide, type TextStyle, type Theme } from "../lib/model";
import { freePath, shapePath } from "../lib/geom";
import { ChartSvg } from "../lib/chart";
import { clean, cleanEmbed, cleanIcon } from "../lib/sanitize";

/**
 * Sincronía de vídeo y audio entre la vista del orador y la ventana del público. El orador
 * («leader») ve el vídeo en silencio y manda las órdenes; el público («follower») suena y obedece.
 */
export type MediaCmd = { id: string; play: boolean; t: number };
export type MediaSync = { role: "leader" | "follower"; send?: (c: MediaCmd) => void; listen?: (fn: (c: MediaCmd) => void) => () => void };
export const MediaSyncContext = createContext<MediaSync | null>(null);

export function textCss(st: TextStyle | undefined, t: Theme, pad = 0): React.CSSProperties {
  const s = st ?? {};
  return {
    fontFamily: fontCss(s.font, t),
    fontSize: s.size ?? 40,
    color: color(s.color, t),
    textAlign: s.align ?? "left",
    fontWeight: s.bold ? (s.font === "@head" ? t.headWeight : 700) : 400,
    fontStyle: s.italic ? "italic" : undefined,
    lineHeight: s.lineH ?? 1.3,
    letterSpacing: s.spacing ? `${s.spacing}em` : s.font === "@head" && (s.size ?? 0) >= 60 ? "-0.02em" : undefined,
    textTransform: s.upper ? "uppercase" : undefined,
    justifyContent: s.valign === "middle" ? "center" : s.valign === "bottom" ? "flex-end" : "flex-start",
    padding: pad,
  };
}

/** Degradado como fondo CSS. */
export function gradCss(g: Grad, t: Theme): string {
  const a = color(g.from, t), b = color(g.to, t);
  return g.type === "radial" ? `radial-gradient(circle at center, ${a}, ${b})` : `linear-gradient(${g.angle + 90}deg, ${a}, ${b})`;
}
/** Borde como CSS. */
export function borderCss(b: Border | undefined, t: Theme): React.CSSProperties {
  if (!b || !b.w) return b?.radius ? { borderRadius: b.radius } : {};
  return { border: `${b.w}px ${b.dash === "dash" ? "dashed" : b.dash === "dot" ? "dotted" : "solid"} ${color(b.color, t)}`, borderRadius: b.radius, boxSizing: "border-box" };
}
const dashArray = (d: string | undefined, w: number) => (d === "dash" ? `${w * 3} ${w * 2}` : d === "dot" ? `0 ${w * 2}` : undefined);

/** Degradado SVG (en el sistema de la caja del objeto). */
function SvgGrad({ id, g, t }: { id: string; g: Grad; t: Theme }) {
  if (g.type === "radial") return <radialGradient id={id}><stop offset="0" stopColor={color(g.from, t)} /><stop offset="1" stopColor={color(g.to, t)} /></radialGradient>;
  const a = (g.angle * Math.PI) / 180, dx = Math.cos(a) / 2, dy = Math.sin(a) / 2;
  return <linearGradient id={id} x1={0.5 - dx} y1={0.5 - dy} x2={0.5 + dx} y2={0.5 + dy}><stop offset="0" stopColor={color(g.from, t)} /><stop offset="1" stopColor={color(g.to, t)} /></linearGradient>;
}

/** Celdas de una tabla con combinaciones: qué celdas se dibujan y con qué extensión. */
export function tableCells(el: TableEl): { r: number; c: number; rs: number; cs: number }[][] {
  const covered = new Set<string>(), out: { r: number; c: number; rs: number; cs: number }[][] = [];
  const nr = el.rows.length, nc = Math.max(0, ...el.rows.map((r) => r.length));
  for (const m of el.merges ?? []) for (let i = m.r; i < Math.min(nr, m.r + m.rs); i++) for (let j = m.c; j < Math.min(nc, m.c + m.cs); j++) if (i !== m.r || j !== m.c) covered.add(`${i},${j}`);
  for (let i = 0; i < nr; i++) {
    const row: { r: number; c: number; rs: number; cs: number }[] = [];
    for (let j = 0; j < nc; j++) {
      if (covered.has(`${i},${j}`)) continue;
      const m = el.merges?.find((x) => x.r === i && x.c === j);
      row.push({ r: i, c: j, rs: m ? Math.min(m.rs, nr - i) : 1, cs: m ? Math.min(m.cs, nc - j) : 1 });
    }
    out.push(row);
  }
  return out;
}

/** Contenido de un elemento, sin posición (la pone quien lo envuelve). */
export const ElBody = memo(function ElBody({ el, theme, hideText, live }: { el: El; theme: Theme; hideText?: boolean; live?: boolean }) {
  const html = useMemo(() => ("html" in el && el.html && el.kind !== "embed" ? clean(el.html) : ""), [el]);
  const gid = useId().replace(/:/g, "");
  switch (el.kind) {
    case "text": return (
      <div className="cl-text" style={{ ...textCss(el.style, theme, el.pad ?? 0), background: el.grad ? gradCss(el.grad, theme) : el.fill ? color(el.fill, theme) : undefined, ...borderCss(el.border, theme) }}>
        {!hideText && <div className="cl-rich" dangerouslySetInnerHTML={{ __html: html }} />}
      </div>
    );
    case "shape": {
      if (el.icon) return (
        <svg className="cl-svg" viewBox="0 0 24 24" fill="none" stroke={color(el.fill, theme)} strokeWidth={el.strokeW || 2} strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: cleanIcon(el.icon) }} />
      );
      const fill = el.grad ? `url(#g${gid})` : color(el.fill, theme, "transparent");
      const sw = el.strokeW ?? 0;
      const d = el.pts ? freePath(el.pts, el.w, el.h, el.closed !== false, el.smooth) : shapePath(el.shape, el.w, el.h, el.flip);
      return (
      <>
        <svg className="cl-svg" width={el.w} height={el.h} viewBox={`0 0 ${el.w} ${el.h}`} preserveAspectRatio="none" style={{ overflow: "visible" }}>
          {el.grad && <defs><SvgGrad id={`g${gid}`} g={el.grad} t={theme} /></defs>}
          <path d={d} fill={el.pts && el.closed === false ? "none" : fill} stroke={el.stroke ? color(el.stroke, theme) : "none"} strokeWidth={sw} strokeDasharray={dashArray(el.dash, sw)} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {html && !hideText && <div className="cl-text cl-shape-text" style={textCss({ align: "center", valign: "middle", color: "@altInk", ...el.style }, theme, 24)}><div className="cl-rich" dangerouslySetInnerHTML={{ __html: html }} /></div>}
      </>
    ); }
    case "image": {
      const c = el.crop, filter = imgFilter(el);
      const bd = borderCss(el.border, theme);
      if (!c) return <img className="cl-img" src={el.src} alt={el.alt ?? ""} draggable={false} style={{ objectFit: el.fit ?? "cover", borderRadius: el.radius ?? 0, filter, ...bd }} />;
      const fw = 1 / Math.max(0.05, 1 - c.l - c.r), fh = 1 / Math.max(0.05, 1 - c.t - c.b);
      return (
        <div className="cl-img-crop" style={{ borderRadius: el.radius ?? 0, ...bd }}>
          <img src={el.src} alt={el.alt ?? ""} draggable={false} style={{ width: `${fw * 100}%`, height: `${fh * 100}%`, left: `${-c.l * fw * 100}%`, top: `${-c.t * fh * 100}%`, filter }} />
        </div>
      );
    }
    case "line": {
      const [x1, y1, x2, y2] = el.flip ? [0, el.h, el.w, 0] : [0, 0, el.w, el.h];
      const c = color(el.stroke, theme);
      const a = Math.atan2(y2 - y1, x2 - x1), L = el.strokeW * 4;
      return (
        <svg className="cl-svg" width={Math.max(1, el.w)} height={Math.max(1, el.h)} style={{ overflow: "visible" }}>
          <line x1={x1} y1={y1} x2={el.arrow ? x2 - Math.cos(a) * L * 0.8 : x2} y2={el.arrow ? y2 - Math.sin(a) * L * 0.8 : y2} stroke={c} strokeWidth={el.strokeW} strokeLinecap="round" strokeDasharray={el.dash ? `${el.strokeW * 3} ${el.strokeW * 2.4}` : undefined} />
          {el.arrow && <path d={`M${x2} ${y2}L${x2 - Math.cos(a - 0.45) * L} ${y2 - Math.sin(a - 0.45) * L}L${x2 - Math.cos(a + 0.45) * L} ${y2 - Math.sin(a + 0.45) * L}Z`} fill={c} />}
        </svg>
      );
    }
    case "table": {
      const acc = color(el.accent ?? "@a1", theme);
      const fs = el.size ?? 28;
      return (
        <table className={`cl-table is-${el.tstyle ?? "banded"}${el.firstCol ? " has-first" : ""}`} style={{ fontFamily: fontCss("@body", theme), fontSize: fs, color: theme.ink, "--cl-acc": acc, "--cl-line": `${theme.muted}55`, ...borderCss(el.border, theme) } as React.CSSProperties}>
          <tbody>{tableCells(el).map((row, i) => <tr key={i} style={{ height: `${100 / Math.max(1, el.rows.length)}%` }} className={i === 0 && el.header !== false ? "is-head" : undefined}>{row.map((c) => <td key={c.c} rowSpan={c.rs > 1 ? c.rs : undefined} colSpan={c.cs > 1 ? c.cs : undefined} className={c.c === 0 ? "is-first" : undefined}>{el.rows[c.r]?.[c.c] ?? ""}</td>)}</tr>)}</tbody>
        </table>
      );
    }
    case "chart": return <ChartSvg el={el} theme={theme} />;
    case "media": return live ? <LiveMedia el={el} theme={theme} /> : <MediaStill el={el} theme={theme} />;
    case "embed": return <EmbedBody html={el.html} title={el.title} />;
  }
});

/** Incrustación de Gaudí o Lope: la copia guardada (SVG o HTML ya saneado al crearla). */
function EmbedBody({ html, title }: { html: string; title: string }) {
  const safe = useMemo(() => cleanEmbed(html), [html]);
  const img = /^\s*<img\b/i.test(safe);
  return <div className={`cl-embed${img ? " is-img" : " is-doc"}`} aria-label={title} dangerouslySetInnerHTML={{ __html: safe }} />;
}

/** Vídeo o audio en reposo (lienzo, miniaturas e impresión): el fotograma o un icono. */
function MediaStill({ el, theme }: { el: MediaEl; theme: Theme }) {
  if (el.media === "video" && el.poster) return <div className="cl-media"><img className="cl-img" src={el.poster} alt="" draggable={false} style={{ objectFit: "cover" }} /><span className="cl-media-play"><Play /></span></div>;
  if (el.media === "video") return <div className="cl-media is-empty"><span className="cl-media-play"><Play /></span></div>;
  return <div className="cl-media is-audio" style={{ background: theme.a[0], color: theme.bg }}><Music /></div>;
}

/** Vídeo o audio al presentar. Se reproduce solo si tiene «autoplay»; si no, con un clic. */
function LiveMedia({ el, theme }: { el: MediaEl; theme: Theme }) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const sync = useContext(MediaSyncContext);
  const leader = sync?.role === "leader";
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    if (el.autoplay) void m.play().catch(() => {});
    return () => { m.pause(); };
  }, [el.autoplay, el.src]);
  // El público sigue las órdenes del orador
  useEffect(() => {
    if (sync?.role !== "follower" || !sync.listen) return;
    return sync.listen((c) => {
      const m = ref.current;
      if (!m || c.id !== el.id) return;
      if (Math.abs(m.currentTime - c.t) > 0.3) m.currentTime = c.t;
      if (c.play && m.paused) void m.play().catch(() => {});
      else if (!c.play && !m.paused) m.pause();
    });
  }, [sync, el.id]);
  const send = () => { const m = ref.current; if (leader && m) sync?.send?.({ id: el.id, play: !m.paused, t: m.currentTime }); };
  const toggle = (e: React.MouseEvent) => { e.stopPropagation(); const m = ref.current; if (!m) return; if (m.paused) void m.play().catch(() => {}); else m.pause(); };
  const events = {
    onPlay: () => { setPlaying(true); send(); }, onPause: () => { setPlaying(false); send(); }, onEnded: () => setPlaying(false), onSeeked: send,
  };
  // Con la ventana del público abierta, el orador no suena: el sonido sale por el público
  const muted = el.muted || leader;
  if (el.media === "video") return (
    <div className="cl-media is-live" onClick={toggle}>
      <video ref={ref} src={el.src} poster={el.poster} loop={el.loop} muted={muted} playsInline preload="auto" {...events} />
      {!playing && <span className="cl-media-play"><Play /></span>}
    </div>
  );
  return (
    <div className="cl-media is-audio is-live" style={{ background: theme.a[0], color: theme.bg }} onClick={toggle}>
      <audio ref={ref} src={el.src} loop={el.loop} muted={leader} preload="auto" {...events} />
      {playing ? <Pause /> : <Music />}
    </div>
  );
}

/** Filtros de imagen (blanco y negro, brillo y contraste). */
export function imgFilter(el: ImageEl): string | undefined {
  const f = [el.gray ? "grayscale(1)" : "", el.bright ? `brightness(${1 + el.bright / 100})` : "", el.contrast ? `contrast(${1 + el.contrast / 100})` : ""].filter(Boolean).join(" ");
  return f || undefined;
}

export const SHADOW = "drop-shadow(0 14px 22px rgb(0 0 0 / 0.28))";

export function elStyle(el: El): React.CSSProperties {
  return {
    left: el.x, top: el.y, width: Math.max(1, Math.abs(el.w)), height: Math.max(1, Math.abs(el.h)),
    transform: el.rot ? `rotate(${el.rot}deg)` : undefined,
    opacity: el.opacity ?? 1,
    filter: el.shadow ? SHADOW : undefined,
  };
}

/** Pie de diapositiva: fecha, texto y número. */
export type FooterInfo = { f: Footer; n: number };
export const footerOn = (fi: FooterInfo | undefined, s: Slide) => !!fi && (fi.f.number || fi.f.date || !!fi.f.text) && !(fi.f.skipTitle && s.layout === "title");
export const footerDate = () => new Intl.DateTimeFormat(document.documentElement.lang || undefined, { dateStyle: "long" }).format(new Date());
export function FooterLayer({ fi, slide, theme }: { fi?: FooterInfo; slide: Slide; theme: Theme }) {
  if (!fi || !footerOn(fi, slide)) return null;
  const dark = (slide.bg ?? layoutBg(slide.layout)) === "@alt";
  const st: React.CSSProperties = { fontFamily: fontCss("@body", theme), color: dark ? theme.altInk : theme.muted, opacity: dark ? 0.75 : 1 };
  return (
    <div className="cl-footer" style={st}>
      <span>{fi.f.date ? footerDate() : ""}</span>
      <span>{fi.f.text ?? ""}</span>
      <span>{fi.f.number ? fi.n : ""}</span>
    </div>
  );
}

export const slideBg = (s: Slide, t: Theme, f: Frame = DEFAULT_FRAME) => color(bgOf(s, f), t, t.bg);

/**
 * Una diapositiva a escala. `step` oculta las entradas animadas que aún no han llegado
 * (presentación) y reproduce los efectos del paso; `still` muestra el estado sin animar.
 * `morphFrom` son los elementos de la diapositiva anterior cuando la transición es Morph.
 */
export const SlideStage = memo(function SlideStage({ slide, theme, scale, step, className, style, children, footer, onLink, frame = DEFAULT_FRAME, live, still, morphFrom, morphDur = 1 }: {
  slide: Slide; theme: Theme; scale: number; step?: number; className?: string; style?: React.CSSProperties; children?: React.ReactNode;
  footer?: FooterInfo; onLink?: (link: string) => void; frame?: Frame;
  /** Al presentar: los vídeos y audios se pueden reproducir. */
  live?: boolean;
  still?: boolean;
  morphFrom?: El[];
  morphDur?: number;
}) {
  const tl = useMemo(() => (step === undefined ? null : timeline(slide)), [slide, step === undefined]); // eslint-disable-line react-hooks/exhaustive-deps
  const pairs = useMemo(() => (morphFrom ? morphPairs(morphFrom, slide.els) : null), [morphFrom, slide.els]);
  const bg = slideBg(slide, theme, frame);
  return (
    <div className={`cl-stage-box ${className ?? ""}`} style={{ width: frame.w * scale, height: frame.h * scale, ...style }}>
      <div className="cl-stage" style={{ width: frame.w, height: frame.h, transform: `scale(${scale})`, background: morphFrom ? "transparent" : bg }}>
        {morphFrom && <div className="cl-morph-bg" style={{ background: bg, animationDuration: `${morphDur}s` }} />}
        <MasterLayer slide={slide} theme={theme} frame={frame} />
        {slide.els.map((el) => (
          <StageEl key={el.id} el={el} theme={theme} live={live} onLink={onLink} tl={tl} step={step} still={still}
            morph={pairs ? pairs.get(el.id) ?? null : undefined} morphDur={morphDur} />
        ))}
        <FooterLayer fi={footer} slide={slide} theme={theme} />
        {children}
      </div>
    </div>
  );
});

/** Un elemento de la diapositiva con sus animaciones (entradas, salidas, énfasis, trayectorias y Morph). */
function StageEl({ el, theme, live, onLink, tl, step, still, morph, morphDur }: {
  el: El; theme: Theme; live?: boolean; onLink?: (l: string) => void; tl: ReturnType<typeof timeline> | null; step?: number; still?: boolean;
  /** undefined: sin Morph; null: elemento nuevo (aparece); El: elemento emparejado (se transforma desde él). */
  morph?: El | null; morphDur: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const st = tl && step !== undefined ? stateAt(tl.entries, el.id, step) : null;
  const dx = st?.dx ?? 0, dy = st?.dy ?? 0;
  // Efectos del paso actual
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !st || still) return;
    const anims = play(node, st.now.filter((e) => e.cls !== "path"), [0, 0]);
    // Trayectorias: del desplazamiento anterior al nuevo
    let bx = dx, by = dy;
    for (const p of st.now.filter((e) => e.cls === "path")) {
      anims.push(node.animate(keyframes(p, [bx, by]), { duration: p.dur, delay: p.at, easing: EASE, fill: "both" }));
      bx += p.dx ?? 0; by += p.dy ?? 0;
    }
    // Viñeta a viñeta
    if (st.hasParas) {
      const leaves = paraNodes(node);
      leaves.forEach((n, i) => { n.style.visibility = st.hiddenParas.has(i) ? "hidden" : ""; });
      for (const p of st.now.filter((e) => e.para !== undefined)) {
        const n = leaves[p.para!];
        if (n) anims.push(n.animate(keyframes({ ...p, para: undefined }), { duration: p.dur, delay: p.at, easing: EASE, fill: "both" }));
      }
    }
    return () => anims.forEach((a) => a.cancel());
  }, [step, still]); // eslint-disable-line react-hooks/exhaustive-deps
  // Viñetas ocultas sin animación (vista siguiente, impresión)
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !st?.hasParas || !still) return;
    paraNodes(node).forEach((n, i) => { n.style.visibility = st.hiddenParas.has(i) ? "hidden" : ""; });
  });
  // Morph
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || morph === undefined) return;
    const dur = morphDur * 1000;
    if (morph === null) {
      const a = node.animate([{ opacity: 0 }, { opacity: el.opacity ?? 1 }], { duration: dur * 0.6, delay: dur * 0.4, easing: "ease-out", fill: "both" });
      return () => a.cancel();
    }
    const f = morph, w = Math.max(1, Math.abs(el.w)), h = Math.max(1, Math.abs(el.h));
    const a = node.animate([
      { left: `${f.x}px`, top: `${f.y}px`, width: `${Math.max(1, Math.abs(f.w))}px`, height: `${Math.max(1, Math.abs(f.h))}px`, rotate: `${f.rot ?? 0}deg`, opacity: f.opacity ?? 1 },
      { left: `${el.x}px`, top: `${el.y}px`, width: `${w}px`, height: `${h}px`, rotate: `${el.rot ?? 0}deg`, opacity: el.opacity ?? 1 },
    ], { duration: dur, easing: "cubic-bezier(.45,0,.2,1)", fill: "both" });
    return () => a.cancel();
  }, [morph]); // eslint-disable-line react-hooks/exhaustive-deps
  const base = elStyle(el);
  const sty: React.CSSProperties = { ...base, visibility: st?.hidden ? "hidden" : undefined, translate: dx || dy ? `${dx}px ${dy}px` : undefined };
  if (morph) { sty.transform = undefined; sty.rotate = `${el.rot ?? 0}deg`; }
  return (
    <div ref={ref} className={`cl-el is-${el.kind}${onLink && el.link ? " is-link" : ""}`} style={sty}
      onClick={onLink ? (e) => {
        const a = (e.target as HTMLElement).closest("a[href]");
        const link = a?.getAttribute("href") ?? el.link;
        if (link) { e.stopPropagation(); e.preventDefault(); onLink(link); }
      } : undefined}>
      <ElBody el={el} theme={theme} live={live} />
      {morph && morph.kind === el.kind && sigChanged(morph, el) && (
        <div className="cl-morph-old" style={{ animationDuration: `${morphDur}s` }}><ElBody el={{ ...morph, w: el.w, h: el.h } as El} theme={theme} /></div>
      )}
    </div>
  );
}

const sigChanged = (a: El, b: El) => JSON.stringify({ ...a, id: 0, x: 0, y: 0, w: 0, h: 0, rot: 0, mk: 0, name: 0, anim: 0, fx: 0 }) !== JSON.stringify({ ...b, id: 0, x: 0, y: 0, w: 0, h: 0, rot: 0, mk: 0, name: 0, anim: 0, fx: 0 });

/** Párrafos de un texto en el orden de la viñeta a viñeta. */
function paraNodes(node: HTMLElement): HTMLElement[] {
  const rich = node.querySelector(".cl-rich");
  if (!rich) return [];
  return [...rich.querySelectorAll<HTMLElement>("li, p, h1, h2, h3, h4, h5, h6")].filter((n) => !n.closest("li") || n.tagName === "LI").filter((n) => !(n.tagName === "P" && n.parentElement?.tagName === "LI"));
}

/** Elementos del patrón detrás de la diapositiva (no se pueden seleccionar). */
export function MasterLayer({ slide, theme, frame }: { slide: Slide; theme: Theme; frame: Frame }) {
  const under = underOf(slide, frame);
  if (!under.length) return null;
  return <>{under.map((el) => <div key={`m-${el.id}`} className={`cl-el is-${el.kind} is-master`} style={elStyle(el)}><ElBody el={el} theme={theme} /></div>)}</>;
}

/** Pasos de animación de una diapositiva (0 = sin clics pendientes). */
export const buildSteps = (s: Slide) => stepsOf(s);
