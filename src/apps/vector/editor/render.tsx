import type { ReactElement, SVGProps } from "react";
import { fontStack, inv, localBounds, matStr, mul, nodeSubs, subsToD, textLayout, textLines } from "./geom";
import { getSymbol, symbolContent } from "./symbols";
import { profileOutline } from "./widthProfile";
import { conicImage, freeImage } from "./paintRaster";
import type { Arrow, Doc, Mat, Node, Paint, Style, TextNode } from "./types";
import { paintColor } from "./types";

/** Lo que se ha dibujado antes que un objeto, con la matriz de su contenedor (para el efecto cristal). */
export type BackItem = { node: Node; m: Mat };
export type RenderCtx = {
  outline: boolean;
  interactive: boolean;
  zoom: number;
  /** Matriz del contenedor en coordenadas del documento. */
  pm?: Mat;
  /** Contenido que queda por debajo (se calcula solo si algún objeto usa cristal). */
  back?: () => BackItem[];
};
const I: Mat = [1, 0, 0, 1, 0, 0];

function paintRef(p: Paint, id: string, which: "fill" | "stroke") {
  if (p.type === "none") return "none";
  if (p.type === "solid") return p.color;
  return `url(#${id}-${which})`;
}

function GradientDef({ p, id, n }: { p: Paint; id: string; n: Node }) {
  if (p.type === "linear")
    return (
      <linearGradient id={id} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2}>
        {p.stops.map((s, i) => (
          <stop key={i} offset={s.offset} stopColor={s.color} stopOpacity={s.opacity} />
        ))}
      </linearGradient>
    );
  if (p.type === "radial")
    return (
      <radialGradient id={id} cx={p.cx} cy={p.cy} r={p.r}>
        {p.stops.map((s, i) => (
          <stop key={i} offset={s.offset} stopColor={s.color} stopOpacity={s.opacity} />
        ))}
      </radialGradient>
    );
  if (p.type === "conic" || p.type === "free") {
    // Imagen generada que cubre la caja del objeto.
    const b = localBounds(n);
    const aspect = b && b.h > 0 ? b.w / b.h : 1;
    const href = p.type === "conic" ? conicImage(p, aspect) : freeImage(p, aspect);
    return (
      <pattern id={id} patternContentUnits="objectBoundingBox" width={1} height={1}>
        <image href={href} width={1} height={1} preserveAspectRatio="none" />
      </pattern>
    );
  }
  if (p.type === "pattern") return <PatternDef p={p} id={id} />;
  return null;
}

/** Patrones: motivos que se repiten en las coordenadas del objeto (escalan y giran con él). */
function PatternDef({ p, id }: { p: Extract<Paint, { type: "pattern" }>; id: string }) {
  if (p.kind === "symbol") {
    const def = p.ref ? getSymbol(p.ref) : undefined;
    const b = def ? unionBounds(def.children) : null;
    if (!def || !b) return <pattern id={id} width={1} height={1} />;
    const k = Math.max(0.01, p.size / 100);
    const gap = Math.max(b.w, b.h) * 0.15;
    const w = (b.w + gap) * k, h = (b.h + gap) * k;
    return (
      <pattern id={id} patternUnits="userSpaceOnUse" width={w} height={h} patternTransform={p.angle ? `rotate(${p.angle})` : undefined}>
        {p.bg && <rect width={w} height={h} fill={p.bg} />}
        <g transform={`scale(${k}) translate(${gap / 2 - b.x} ${gap / 2 - b.y})`}>
          {def.children.map((c) => <ArtNode key={c.id} node={c} ctx={{ outline: false, interactive: false, zoom: 1 }} />)}
        </g>
      </pattern>
    );
  }
  const s = Math.max(0.5, p.size);
  const motif = {
    dots: <circle cx={s / 2} cy={s / 2} r={s * 0.22} fill={p.color} />,
    stripes: <rect width={s} height={s / 2} fill={p.color} />,
    grid: <path d={`M0 0H${s}M0 0V${s}`} stroke={p.color} strokeWidth={Math.max(0.3, s * 0.08)} fill="none" />,
    checker: <path d={`M0 0H${s / 2}V${s / 2}H0ZM${s / 2} ${s / 2}H${s}V${s}H${s / 2}Z`} fill={p.color} />,
    waves: <path d={`M0 ${s * 0.6}Q${s / 4} ${s * 0.2} ${s / 2} ${s * 0.6}T${s} ${s * 0.6}`} stroke={p.color} strokeWidth={Math.max(0.3, s * 0.1)} fill="none" />,
  }[p.kind];
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width={s} height={s} patternTransform={p.angle ? `rotate(${p.angle})` : undefined}>
      {p.bg && <rect width={s} height={s} fill={p.bg} />}
      {motif}
    </pattern>
  );
}

function unionBounds(ns: Node[]) {
  let r: { x: number; y: number; w: number; h: number } | null = null;
  for (const c of ns) {
    const lb = localBounds(c);
    if (!lb) continue;
    const pts = [[lb.x, lb.y], [lb.x + lb.w, lb.y], [lb.x, lb.y + lb.h], [lb.x + lb.w, lb.y + lb.h]].map(([x, y]) => ({ x: c.m[0] * x + c.m[2] * y + c.m[4], y: c.m[1] * x + c.m[3] * y + c.m[5] }));
    const x0 = Math.min(...pts.map((q) => q.x)), y0 = Math.min(...pts.map((q) => q.y)), x1 = Math.max(...pts.map((q) => q.x)), y1 = Math.max(...pts.map((q) => q.y));
    r = r ? { x: Math.min(r.x, x0), y: Math.min(r.y, y0), w: Math.max(r.x + r.w, x1) - Math.min(r.x, x0), h: Math.max(r.y + r.h, y1) - Math.min(r.y, y0) } : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  return r;
}

const ARROW_SHAPES: Record<Exclude<Arrow, "none">, { d: string; w: number; h: number; ref: number; fill: boolean }> = {
  arrow: { d: "M0 0L5 3L0 6", w: 6, h: 6, ref: 4.2, fill: false },
  triangle: { d: "M0 0L6 3L0 6Z", w: 6, h: 6, ref: 3, fill: true },
  circle: { d: "M3 0A3 3 0 1 1 3 6A3 3 0 1 1 3 0Z", w: 6, h: 6, ref: 3, fill: true },
  square: { d: "M0 0H5V5H0Z", w: 5, h: 5, ref: 2.5, fill: true },
  bar: { d: "M1 0V6", w: 2, h: 6, ref: 1, fill: false },
};
const hasArrows = (st: Style) => (st.startArrow && st.startArrow !== "none") || (st.endArrow && st.endArrow !== "none");
const arrowColor = (st: Style) => (st.stroke.type === "none" ? "none" : paintColor(st.stroke));

/** Marcadores SVG de las puntas de flecha (escalan con el grosor del trazo). */
function ArrowDefs({ st, id }: { st: Style; id: string }) {
  const color = arrowColor(st);
  return (
    <>
      {(["start", "end"] as const).map((w) => {
        const a = w === "start" ? st.startArrow : st.endArrow;
        if (!a || a === "none") return null;
        const sh = ARROW_SHAPES[a];
        return (
          <marker key={w} id={`${id}-${w}`} viewBox={`-1 -1 ${sh.w + 2} ${sh.h + 2}`} refX={sh.ref} refY={sh.h / 2} markerWidth={sh.w + 2} markerHeight={sh.h + 2}
            orient={w === "start" ? "auto-start-reverse" : "auto"} markerUnits="strokeWidth" overflow="visible">
            <path d={sh.d} fill={sh.fill ? color : "none"} stroke={sh.fill ? "none" : color} strokeWidth={1} strokeLinecap="round" strokeLinejoin="round" />
          </marker>
        );
      })}
    </>
  );
}

function styleProps(st: Style, id: string, ctx: RenderCtx): SVGProps<SVGElement> {
  if (ctx.outline)
    return { fill: "none", stroke: "var(--outline-ink, #000)", strokeWidth: 1, vectorEffect: "non-scaling-stroke" };
  return {
    fill: paintRef(st.fill, id, "fill"),
    stroke: paintRef(st.stroke, id, "stroke"),
    strokeWidth: st.stroke.type === "none" ? undefined : st.strokeWidth,
    strokeLinecap: st.cap,
    strokeLinejoin: st.join,
    strokeDasharray: st.dash.length ? st.dash.join(" ") : undefined,
    markerStart: st.startArrow && st.startArrow !== "none" && st.stroke.type !== "none" ? `url(#${id}-start)` : undefined,
    markerEnd: st.endArrow && st.endArrow !== "none" && st.stroke.type !== "none" ? `url(#${id}-end)` : undefined,
  };
}

function textEl(n: TextNode, props: SVGProps<SVGTextElement>) {
  const anchor = n.align === "left" ? "start" : n.align === "center" ? "middle" : "end";
  return (
    <text
      {...props}
      fontFamily={fontStack(n.font)}
      fontSize={n.size}
      fontWeight={n.weight}
      fontStyle={n.italic ? "italic" : undefined}
      letterSpacing={n.tracking ? (n.tracking / 1000) * n.size : undefined}
      textAnchor={anchor}
      textDecoration={n.decoration}
      style={{
        whiteSpace: "pre",
        fontVariantCaps: n.caps === "small" ? "small-caps" : undefined,
        fontFeatureSettings: [n.oldstyle && '"onum" 1', n.noLigatures && '"liga" 0'].filter(Boolean).join(", ") || undefined,
      }}
    >
      {n.onPath ? (
        <textPath href={`#tp-${n.id}`} startOffset={`${n.onPath.offset}%`}>{textLines(n)[0]}</textPath>
      ) : textLayout(n).map((l, i) => (
        <tspan key={i} x={l.x} y={l.y}>
          {l.text || " "}
        </tspan>
      ))}
    </text>
  );
}

/** Primitive element for a leaf (used in clipPath where <g> is not allowed). */
export function primitive(n: Node, extra: Record<string, unknown>, ctx: RenderCtx): ReactElement | null {
  const st = "style" in n ? styleProps(n.style, n.id, ctx) : {};
  const p = { ...st, ...extra } as Record<string, unknown>;
  switch (n.type) {
    case "rect":
      if (n.smooth && n.rx > 0) return <path d={subsToD(nodeSubs(n)!)} {...p} />;
      return <rect width={Math.abs(n.w)} height={Math.abs(n.h)} rx={n.rx || undefined} {...p} />;
    case "ellipse":
      return <ellipse cx={n.w / 2} cy={n.h / 2} rx={Math.abs(n.w / 2)} ry={Math.abs(n.h / 2)} {...p} />;
    case "polygon":
    case "star":
    case "path":
      return <path d={subsToD(nodeSubs(n)!)} fillRule={n.type === "path" ? n.fillRule : undefined} {...p} />;
    case "text":
      if (n.onPath) return <g><defs><path id={`tp-${n.id}`} d={subsToD(n.onPath.subs)} /></defs>{textEl(n, p as SVGProps<SVGTextElement>)}</g>;
      return textEl(n, p as SVGProps<SVGTextElement>);
    case "image":
      return ctx.outline ? (
        <rect width={n.w} height={n.h} {...(p as object)} fill="none" stroke="#000" vectorEffect="non-scaling-stroke" />
      ) : (
        <image href={n.href} width={n.w} height={n.h} preserveAspectRatio="none" {...p} />
      );
    default:
      return null;
  }
}

/** Modo de fusión y efectos (sombra, desenfoque, ruido, cristal) envuelven al objeto en un grupo con filtro. */
export function ArtNode(props: { node: Node; ctx: RenderCtx; locked?: boolean }) {
  const n = props.node;
  const ctx = props.ctx;
  if (!n.visible) return null;
  let inner = <ArtNodeBody {...props} />;
  if (ctx.outline) return inner;
  const sh = n.fx?.shadow;
  const blur = n.fx?.blur ?? 0;
  const noise = n.fx?.noise && n.fx.noise.amount > 0 ? n.fx.noise : undefined;
  const glass = n.fx?.glass && ctx.back && n.type !== "group" && n.type !== "symbol" ? n.fx.glass : undefined;
  const blend = n.blend && n.blend !== "normal" ? n.blend : undefined;
  const tex = n.fx?.texture && (n.fx.texture.rough > 0 || n.fx.texture.grain > 0) ? n.fx.texture : undefined;
  if (!sh && !blur && !noise && !glass && !blend && !tex) return inner;
  const fid = `fx-${n.id}`;
  const hasFilter = !!(sh || blur > 0 || noise || tex);
  let src = "SourceGraphic";
  const prims: ReactElement[] = [];
  if (tex) {
    // Bordes irregulares: el contorno se desplaza con ruido. Grano: un umbral sobre ruido fino abre poros.
    const seed = tex.seed ?? 7;
    const sz = Math.max(0.2, tex.size);
    if (tex.rough > 0) {
      prims.push(
        <feTurbulence key="tr" type="fractalNoise" baseFrequency={0.35 / sz} numOctaves={2} seed={seed} result="trn" />,
        <feDisplacementMap key="td" in={src} in2="trn" scale={tex.rough} xChannelSelector="R" yChannelSelector="G" result="trd" />,
      );
      src = "trd";
    }
    if (tex.grain > 0) {
      const th = 0.3 + tex.grain * 0.4;
      prims.push(
        <feTurbulence key="tg" type="fractalNoise" baseFrequency={0.9 / sz} numOctaves={3} seed={seed + 1} result="tgn" />,
        <feColorMatrix key="tm" in="tgn" type="matrix" values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  7 0 0 0 ${(0.5 - 7 * th).toFixed(3)}`} result="tga" />,
        <feComposite key="tc" in={src} in2="tga" operator="in" result="tgc" />,
      );
      src = "tgc";
    }
  }
  if (blur > 0) { prims.push(<feGaussianBlur key="b" in={src} stdDeviation={blur} result="b" />); src = "b"; }
  if (noise) {
    prims.push(
      <feTurbulence key="t" type="fractalNoise" baseFrequency={0.9 / Math.max(0.2, noise.size)} numOctaves={3} stitchTiles="stitch" result="nt" />,
      <feColorMatrix key="g" in="nt" type="saturate" values="0" result="ng" />,
      <feComponentTransfer key="a" in="ng" result="na"><feFuncA type="linear" slope={0} intercept={noise.amount} /></feComponentTransfer>,
      <feComposite key="c" in="na" in2={src} operator="in" result="nm" />,
      <feBlend key="m" in="nm" in2={src} mode="overlay" result="n" />,
    );
    src = "n";
  }
  if (sh) prims.push(<feDropShadow key="s" in={src} dx={sh.x} dy={sh.y} stdDeviation={sh.blur / 2} floodColor={sh.color} floodOpacity={sh.opacity} />);
  if (glass) inner = <g opacity={glass.tint}>{inner}</g>;
  return (
    <g style={blend ? { mixBlendMode: blend } : undefined} filter={hasFilter ? `url(#${fid})` : undefined}>
      {hasFilter && (
        <defs>
          <filter id={fid} x="-50%" y="-50%" width="200%" height="200%" colorInterpolationFilters="sRGB">{prims}</filter>
        </defs>
      )}
      {glass && <GlassBackdrop n={n} ctx={ctx} glass={glass} />}
      {inner}
    </g>
  );
}

function GlassBackdrop({ n, ctx, glass }: { n: Node; ctx: RenderCtx; glass: NonNullable<NonNullable<Node["fx"]>["glass"]> }) {
  const items = ctx.back!();
  const plain: RenderCtx = { outline: false, interactive: false, zoom: ctx.zoom };
  const cid = `glc-${n.id}`, fid = `glf-${n.id}`;
  return (
    <g clipPath={`url(#${cid})`} pointerEvents="none">
      <defs>
        <clipPath id={cid}>{primitive(n, { transform: matStr(n.m) }, plain)}</clipPath>
        <filter id={fid} x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
          {glass.distort > 0 && <feTurbulence type="turbulence" baseFrequency={0.012} numOctaves={2} seed={3} result="w" />}
          {glass.distort > 0 && <feDisplacementMap in="SourceGraphic" in2="w" scale={glass.distort} xChannelSelector="R" yChannelSelector="G" result="d" />}
          <feGaussianBlur in={glass.distort > 0 ? "d" : "SourceGraphic"} stdDeviation={glass.blur} />
        </filter>
      </defs>
      <g filter={`url(#${fid})`}>
        <g transform={matStr(inv(ctx.pm ?? I))}>
          {items.map((it, i) => (
            <g key={`${it.node.id}-${i}`} transform={matStr(it.m)}><ArtNode node={it.node} ctx={plain} /></g>
          ))}
        </g>
      </g>
    </g>
  );
}

/** Contexto de los hijos de un grupo: matriz acumulada y lo que queda debajo de cada uno. */
function childCtx(ctx: RenderCtx, g: Node, siblings: Node[], i: number): RenderCtx {
  if (!ctx.back) return ctx;
  const pm = mul(ctx.pm ?? I, g.m);
  const parentBack = ctx.back;
  return { ...ctx, pm, back: () => [...parentBack(), ...siblings.slice(0, i).map((c) => ({ node: c, m: pm }))] };
}

function ArtNodeBody({ node: n, ctx, locked }: { node: Node; ctx: RenderCtx; locked?: boolean }) {
  const isLocked = locked || n.locked;
  const common: Record<string, unknown> = {
    transform: matStr(n.m),
    opacity: n.opacity !== 1 && !ctx.outline ? n.opacity : undefined,
  };
  if (ctx.interactive) {
    common["data-node-id"] = n.id;
    if (isLocked) common.pointerEvents = "none";
  }
  if (n.type === "symbol") {
    const kids = symbolContent(n);
    if (!kids) return null;
    // El contenido no es interactivo: se selecciona y transforma la instancia completa.
    const inner = { ...ctx, interactive: false };
    return (
      <g {...common} data-symbol={ctx.interactive ? n.ref : undefined}>
        {kids.map((c) => <ArtNode key={c.id} node={c} ctx={inner} />)}
        {ctx.interactive && !isLocked && (() => { const b = localBounds(n); return b ? <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="transparent" /> : null; })()}
      </g>
    );
  }
  if (n.type === "group") {
    if (n.omask && n.children.length > 1 && !ctx.outline) {
      const mask = n.children[n.children.length - 1];
      const rest = n.children.slice(0, -1);
      const mid = `om-${n.id}`;
      return (
        <g {...common}>
          <defs>
            <mask id={mid} maskUnits="userSpaceOnUse" x={-1e5} y={-1e5} width={2e5} height={2e5}>
              <ArtNode node={{ ...mask, visible: true }} ctx={{ outline: false, interactive: false, zoom: ctx.zoom }} />
            </mask>
          </defs>
          <g mask={`url(#${mid})`}>
            {rest.map((c, i) => <ArtNode key={c.id} node={c} ctx={childCtx(ctx, n, rest, i)} locked={isLocked} />)}
          </g>
          {/* La máscara no se ve, pero se puede tocar para seleccionar el grupo. */}
          {ctx.interactive && <g opacity={0}><ArtNode node={{ ...mask, visible: true }} ctx={ctx} locked={isLocked} /></g>}
        </g>
      );
    }
    if (n.clip && n.children.length > 1) {
      const mask = n.children[n.children.length - 1];
      const rest = n.children.slice(0, -1);
      const cid = `clip-${n.id}`;
      return (
        <g {...common}>
          <defs>
            <clipPath id={cid}>{primitive(mask, { transform: matStr(mask.m) }, { ...ctx, outline: false })}</clipPath>
          </defs>
          <g clipPath={ctx.outline ? undefined : `url(#${cid})`}>
            {rest.map((c, i) => (
              <ArtNode key={c.id} node={c} ctx={childCtx(ctx, n, rest, i)} locked={isLocked} />
            ))}
          </g>
          {ctx.outline && <ArtNode node={{ ...mask, visible: true }} ctx={ctx} locked={isLocked} />}
          {!ctx.outline && "style" in mask && (mask.style.stroke.type !== "none" || ctx.interactive) && (
            <ArtNode
              node={{ ...mask, visible: true, style: { ...mask.style, fill: { type: "none" } } } as Node}
              ctx={ctx}
              locked={isLocked}
            />
          )}
        </g>
      );
    }
    return (
      <g {...common}>
        {n.children.map((c, i) => (
          <ArtNode key={c.id} node={c} ctx={childCtx(ctx, n, n.children, i)} locked={isLocked} />
        ))}
      </g>
    );
  }
  const defs =
    "style" in n && !ctx.outline && (n.style.fill.type !== "none" && n.style.fill.type !== "solid" || n.style.stroke.type !== "none" && n.style.stroke.type !== "solid" || hasArrows(n.style)) ? (
      <defs>
        <GradientDef p={n.style.fill} id={`${n.id}-fill`} n={n} />
        <GradientDef p={n.style.stroke} id={`${n.id}-stroke`} n={n} />
        {hasArrows(n.style) && <ArrowDefs st={n.style} id={n.id} />}
      </defs>
    ) : null;
  // wider invisible hit area for thin or unfilled strokes
  const hit =
    ctx.interactive && !isLocked && "style" in n && n.type !== "text" && n.style.stroke.type !== "none"
      ? primitive(n, { fill: "none", stroke: "transparent", strokeWidth: Math.max(n.style.strokeWidth, 8 / ctx.zoom), strokeDasharray: undefined, vectorEffect: undefined, opacity: undefined, markerStart: undefined, markerEnd: undefined }, { ...ctx, outline: false })
      : null;
  // Trazo con perfil de anchura: el relleno sin trazo y, encima, la forma del trazo rellena con su color.
  const profiled = n.type === "path" && n.widths?.length && n.style.stroke.type !== "none" && !ctx.outline;
  return (
    <g {...common}>
      {defs}
      {profiled ? (
        <>
          {primitive(n, { stroke: "none", markerStart: undefined, markerEnd: undefined }, ctx)}
          <path d={subsToD(profileOutline(n))} fill={paintRef(n.style.stroke, n.id, "stroke")} fillRule="nonzero" />
        </>
      ) : primitive(n, {}, ctx)}
      {hit}
    </g>
  );
}

const usesGlass = (ns: Node[]): boolean => ns.some((n) => !!n.fx?.glass || (n.type === "group" && usesGlass(n.children)));

export function DocArt({ doc, ctx }: { doc: Doc; ctx: RenderCtx }) {
  const glass = !ctx.outline && doc.layers.some((l) => usesGlass(l.children));
  const order: Node[] = [];
  if (glass) for (const l of doc.layers) if (l.visible) order.push(...l.children);
  const at = (n: Node) => (glass ? { ...ctx, pm: I, back: () => order.slice(0, order.indexOf(n)).map((node) => ({ node, m: I })) } : ctx);
  return (
    <>
      {doc.layers.map((l) =>
        l.visible ? (
          <g key={l.id} data-layer-id={l.id}>
            {l.children.map((n) => (
              <ArtNode key={n.id} node={n} ctx={at(n)} locked={l.locked} />
            ))}
          </g>
        ) : null,
      )}
    </>
  );
}
