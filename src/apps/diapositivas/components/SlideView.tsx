/** Dibujo de una diapositiva y de sus elementos (lienzo, miniaturas, presentación e impresión). */
import { memo, useMemo } from "react";
import { SH, SW, color, fontCss, layoutBg, type El, type Footer, type ImageEl, type Slide, type TextStyle, type Theme } from "../lib/model";
import { shapePath } from "../lib/geom";
import { ChartSvg } from "../lib/chart";
import { clean } from "../lib/sanitize";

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

/** Contenido de un elemento, sin posición (la pone quien lo envuelve). */
export const ElBody = memo(function ElBody({ el, theme, hideText }: { el: El; theme: Theme; hideText?: boolean }) {
  const html = useMemo(() => ("html" in el && el.html ? clean(el.html) : ""), [el]);
  switch (el.kind) {
    case "text": return (
      <div className="cl-text" style={{ ...textCss(el.style, theme, el.pad ?? 0), background: el.fill ? color(el.fill, theme) : undefined }}>
        {!hideText && <div className="cl-rich" dangerouslySetInnerHTML={{ __html: html }} />}
      </div>
    );
    case "shape": return (
      <>
        <svg className="cl-svg" width={el.w} height={el.h} viewBox={`0 0 ${el.w} ${el.h}`} preserveAspectRatio="none">
          <path d={shapePath(el.shape, el.w, el.h, el.flip)} fill={color(el.fill, theme, "transparent")} stroke={el.stroke ? color(el.stroke, theme) : "none"} strokeWidth={el.strokeW ?? 0} vectorEffect="non-scaling-stroke" />
        </svg>
        {html && !hideText && <div className="cl-text cl-shape-text" style={textCss({ align: "center", valign: "middle", color: "@altInk", ...el.style }, theme, 24)}><div className="cl-rich" dangerouslySetInnerHTML={{ __html: html }} /></div>}
      </>
    );
    case "image": {
      const c = el.crop, filter = imgFilter(el);
      if (!c) return <img className="cl-img" src={el.src} alt={el.alt ?? ""} draggable={false} style={{ objectFit: el.fit ?? "cover", borderRadius: el.radius ?? 0, filter }} />;
      const fw = 1 / Math.max(0.05, 1 - c.l - c.r), fh = 1 / Math.max(0.05, 1 - c.t - c.b);
      return (
        <div className="cl-img-crop" style={{ borderRadius: el.radius ?? 0 }}>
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
        <table className="cl-table" style={{ fontFamily: fontCss("@body", theme), fontSize: fs, color: theme.ink, "--cl-acc": acc, "--cl-line": `${theme.muted}55` } as React.CSSProperties}>
          <tbody>{el.rows.map((r, i) => <tr key={i} className={i === 0 && el.header !== false ? "is-head" : undefined}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
        </table>
      );
    }
    case "chart": return <ChartSvg el={el} theme={theme} />;
  }
});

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

export const slideBg = (s: Slide, t: Theme) => color(s.bg ?? "@bg", t, t.bg);

/**
 * Una diapositiva a escala. `step` oculta las entradas animadas que aún no han llegado
 * (presentación); `play` marca las que entran en este paso.
 */
export const SlideStage = memo(function SlideStage({ slide, theme, scale, step, className, style, children, footer, onLink }: {
  slide: Slide; theme: Theme; scale: number; step?: number; className?: string; style?: React.CSSProperties; children?: React.ReactNode;
  footer?: FooterInfo; onLink?: (link: string) => void;
}) {
  return (
    <div className={`cl-stage-box ${className ?? ""}`} style={{ width: SW * scale, height: SH * scale, ...style }}>
      <div className="cl-stage" style={{ transform: `scale(${scale})`, background: slideBg(slide, theme) }}>
        {slide.els.map((el) => {
          const pending = step !== undefined && el.anim && el.anim.order > step;
          const enter = step !== undefined && el.anim && el.anim.order === step && step > 0;
          return (
            <div key={el.id} className={`cl-el is-${el.kind}${enter ? ` cl-in-${el.anim!.kind}${el.anim!.dir ? `-${el.anim!.dir}` : ""}` : ""}${onLink && el.link ? " is-link" : ""}`} style={{ ...elStyle(el), visibility: pending ? "hidden" : undefined }}
              onClick={onLink ? (e) => {
                const a = (e.target as HTMLElement).closest("a[href]");
                const link = a?.getAttribute("href") ?? el.link;
                if (link) { e.stopPropagation(); e.preventDefault(); onLink(link); }
              } : undefined}>
              <ElBody el={el} theme={theme} />
            </div>
          );
        })}
        <FooterLayer fi={footer} slide={slide} theme={theme} />
        {children}
      </div>
    </div>
  );
});

/** Pasos de animación de una diapositiva (0 = sin entradas pendientes). */
export const buildSteps = (s: Slide) => Math.max(0, ...s.els.map((e) => e.anim?.order ?? 0));
