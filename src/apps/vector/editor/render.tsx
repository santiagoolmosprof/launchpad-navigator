import type { ReactElement, SVGProps } from "react";
import { fontStack, localBounds, matStr, nodeSubs, subsToD, textAnchorX, textLines } from "./geom";
import { getSymbol } from "./symbols";
import type { Doc, Node, Paint, Style, TextNode } from "./types";

export type RenderCtx = { outline: boolean; interactive: boolean; zoom: number };

function paintRef(p: Paint, id: string, which: "fill" | "stroke") {
  if (p.type === "none") return "none";
  if (p.type === "solid") return p.color;
  return `url(#${id}-${which})`;
}

function GradientDef({ p, id }: { p: Paint; id: string }) {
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
  return null;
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
      style={{ whiteSpace: "pre" }}
    >
      {n.onPath ? (
        <textPath href={`#tp-${n.id}`} startOffset={`${n.onPath.offset}%`}>{textLines(n)[0]}</textPath>
      ) : textLines(n).map((l, i) => (
        <tspan key={i} x={textAnchorX(n)} y={n.size * 0.8 + i * n.size * n.lineHeight}>
          {l || " "}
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

/** Modo de fusión y efectos (sombra, desenfoque) envuelven al objeto en un grupo con filtro. */
export function ArtNode(props: { node: Node; ctx: RenderCtx; locked?: boolean }) {
  const n = props.node;
  if (!n.visible) return null;
  const inner = <ArtNodeBody {...props} />;
  if (props.ctx.outline) return inner;
  const sh = n.fx?.shadow;
  const blur = n.fx?.blur ?? 0;
  const blend = n.blend && n.blend !== "normal" ? n.blend : undefined;
  if (!sh && !blur && !blend) return inner;
  const fid = `fx-${n.id}`;
  return (
    <g style={blend ? { mixBlendMode: blend } : undefined} filter={sh || blur ? `url(#${fid})` : undefined}>
      {(sh || blur > 0) && (
        <defs>
          <filter id={fid} x="-50%" y="-50%" width="200%" height="200%" colorInterpolationFilters="sRGB">
            {blur > 0 && <feGaussianBlur in="SourceGraphic" stdDeviation={blur} result="b" />}
            {sh && <feDropShadow in={blur > 0 ? "b" : "SourceGraphic"} dx={sh.x} dy={sh.y} stdDeviation={sh.blur / 2} floodColor={sh.color} floodOpacity={sh.opacity} />}
          </filter>
        </defs>
      )}
      {inner}
    </g>
  );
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
    const def = getSymbol(n.ref);
    if (!def) return null;
    // El contenido no es interactivo: se selecciona y transforma la instancia completa.
    const inner = { ...ctx, interactive: false };
    return (
      <g {...common} data-symbol={ctx.interactive ? n.ref : undefined}>
        {def.children.map((c) => <ArtNode key={c.id} node={c} ctx={inner} />)}
        {ctx.interactive && !isLocked && (() => { const b = localBounds(n); return b ? <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="transparent" /> : null; })()}
      </g>
    );
  }
  if (n.type === "group") {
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
            {rest.map((c) => (
              <ArtNode key={c.id} node={c} ctx={ctx} locked={isLocked} />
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
        {n.children.map((c) => (
          <ArtNode key={c.id} node={c} ctx={ctx} locked={isLocked} />
        ))}
      </g>
    );
  }
  const defs =
    "style" in n && !ctx.outline && (n.style.fill.type !== "none" && n.style.fill.type !== "solid" || n.style.stroke.type === "linear" || n.style.stroke.type === "radial") ? (
      <defs>
        <GradientDef p={n.style.fill} id={`${n.id}-fill`} />
        <GradientDef p={n.style.stroke} id={`${n.id}-stroke`} />
      </defs>
    ) : null;
  // wider invisible hit area for thin or unfilled strokes
  const hit =
    ctx.interactive && !isLocked && "style" in n && n.type !== "text" && n.style.stroke.type !== "none"
      ? primitive(n, { fill: "none", stroke: "transparent", strokeWidth: Math.max(n.style.strokeWidth, 8 / ctx.zoom), strokeDasharray: undefined, vectorEffect: undefined, opacity: undefined }, { ...ctx, outline: false })
      : null;
  return (
    <g {...common}>
      {defs}
      {primitive(n, {}, ctx)}
      {hit}
    </g>
  );
}

export function DocArt({ doc, ctx }: { doc: Doc; ctx: RenderCtx }) {
  return (
    <>
      {doc.layers.map((l) =>
        l.visible ? (
          <g key={l.id} data-layer-id={l.id}>
            {l.children.map((n) => (
              <ArtNode key={n.id} node={n} ctx={ctx} locked={l.locked} />
            ))}
          </g>
        ) : null,
      )}
    </>
  );
}
