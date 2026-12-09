/**
 * Gráfico de Cajal en SVG: columnas, barras, líneas, área y circular (anillo).
 * Marcas finas con extremos redondeados de 4 px apoyados en la línea base, 2 px de separación
 * entre rellenos, líneas de 2 px, ejes y cuadrícula discretos, leyenda con dos o más series y
 * descripción emergente al pasar por encima.
 */
import { useMemo, useState } from "react";
import { tt, locale } from "@/suite/i18n";
import { niceTicks, SERIES_DARK, SERIES_LIGHT, type ChartData } from "../lib/chart";
import type { Chart } from "../lib/model";

type Props = { chart: Chart; data: ChartData | null; w: number; h: number; dark: boolean; fmt: (v: number) => string };

const loc = () => (locale().startsWith("en") ? "en-GB" : "es-ES");
const compact = (v: number) => {
  const a = Math.abs(v);
  return v.toLocaleString(loc(), a >= 1e6 ? { notation: "compact", maximumFractionDigits: 1 } : { maximumFractionDigits: a < 10 ? 2 : 0, useGrouping: (a >= 1000 ? "always" : false) as unknown as boolean });
};
const TEXT = { fill: "var(--foreground)" };
const MUTED = { fill: "var(--muted-foreground)" };
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Rectángulo con las dos esquinas del extremo de datos redondeadas (arriba, abajo, derecha o izquierda). */
function bar(x: number, y: number, w: number, h: number, end: "top" | "bottom" | "right" | "left" | "none") {
  const r = end === "none" ? 0 : Math.max(0, Math.min(4, (end === "top" || end === "bottom" ? w : h) / 2, end === "top" || end === "bottom" ? h : w));
  if (w <= 0 || h <= 0) return "";
  if (!r) return `M${x},${y}h${w}v${h}h${-w}z`;
  switch (end) {
    case "top": return `M${x},${y + h}V${y + r}a${r},${r} 0 0 1 ${r},${-r}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}V${y + h}z`;
    case "bottom": return `M${x},${y}h${w}V${y + h - r}a${r},${r} 0 0 1 ${-r},${r}h${-(w - 2 * r)}a${r},${r} 0 0 1 ${-r},${-r}z`;
    case "right": return `M${x},${y}H${x + w - r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 ${-r},${r}H${x}z`;
    default: return `M${x + w},${y}V${y + h}H${x + r}a${r},${r} 0 0 1 ${-r},${-r}v${-(h - 2 * r)}a${r},${r} 0 0 1 ${r},${-r}z`;
  }
}

export function ChartView({ chart, data, w, h, dark, fmt }: Props) {
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const colors = dark ? SERIES_DARK : SERIES_LIGHT;
  const surface = dark ? "#1E1F1C" : "#FFFFFF";
  const pad = 14;
  const titleH = chart.title ? 24 : 0;
  const multi = !!data && (chart.type === "pie" ? true : data.series.length > 1);
  const legendH = multi && !chart.noLegend && chart.type !== "pie" ? 22 : 0;

  const geo = useMemo(() => {
    if (!data || chart.type === "pie") return null;
    const n = data.categories.length;
    const stacked = !!chart.stacked && chart.type !== "line";
    let min = 0, max = 0;
    for (let i = 0; i < n; i++) {
      if (stacked) {
        let pos = 0, neg = 0;
        for (const s of data.series) { const v = s.values[i] ?? 0; if (v >= 0) pos += v; else neg += v; }
        max = Math.max(max, pos); min = Math.min(min, neg);
      } else for (const s of data.series) { const v = s.values[i]; if (v !== null) { max = Math.max(max, v); min = Math.min(min, v); } }
    }
    if (chart.type === "line" && !stacked) {
      // en líneas el eje no tiene por qué empezar en cero si todos los valores están lejos
      const vals = data.series.flatMap((s) => s.values.filter((v): v is number => v !== null));
      const lo = Math.min(...vals), hi = Math.max(...vals);
      if (lo > 0 && lo > (hi - lo) * 1.5) { min = lo; max = hi; }
    }
    const ticks = niceTicks(min, max);
    const horizontal = chart.type === "bar";
    const labelW = horizontal ? Math.min(110, Math.max(...data.categories.map((c) => short(c, 16).length)) * 6.4 + 10) : Math.max(...ticks.map((t) => compact(t).length)) * 6.6 + 10;
    const left = pad + labelW, right = w - pad - (horizontal ? 14 : 4);
    const top = pad + titleH + legendH + 6, bottom = h - pad - (horizontal ? 18 : 22);
    return { n, ticks, lo: ticks[0], hi: ticks[ticks.length - 1], left, right, top, bottom, horizontal, stacked };
  }, [data, chart.type, chart.stacked, w, h, titleH, legendH]);

  if (!data) {
    return <div className="cj-chart-empty">{tt("No hay números en el rango {0}.", chart.range)}</div>;
  }

  const legend = legendH > 0 && (
    <g transform={`translate(${pad},${pad + titleH + 4})`}>
      {(() => {
        let x = 0;
        return data.series.map((s, i) => {
          const label = short(s.name, 22);
          const el = <g key={i} transform={`translate(${x},0)`}><rect width="10" height="10" rx="2" y="1" fill={colors[i]} /><text x="15" y="10" fontSize="11.5" style={TEXT}>{label}</text></g>;
          x += 15 + label.length * 6.4 + 14;
          return el;
        });
      })()}
    </g>
  );
  const title = chart.title && <text x={pad} y={pad + 13} fontSize="13.5" fontWeight="600" style={TEXT}>{short(chart.title, Math.floor((w - pad * 2) / 7.5))}</text>;

  /* ───── Circular ───── */
  if (chart.type === "pie") {
    const s = data.series[0];
    let items = data.categories.map((c, i) => ({ name: c, v: s.values[i] ?? 0, i })).filter((x) => x.v > 0);
    if (items.length > 8) { const rest = items.slice(7).reduce((t, x) => t + x.v, 0); items = [...items.slice(0, 7), { name: tt("Otros"), v: rest, i: 7 }]; }
    const total = items.reduce((t, x) => t + x.v, 0) || 1;
    const legendW = chart.noLegend ? 0 : Math.min(190, w * 0.42);
    const cx = pad + (w - pad * 2 - legendW) / 2, cy = pad + titleH + (h - pad * 2 - titleH) / 2;
    const R = Math.max(10, Math.min((w - pad * 2 - legendW) / 2, (h - pad * 2 - titleH) / 2) - 4), r0 = R * 0.56;
    let a = -Math.PI / 2;
    const arcs = items.map((it, k) => {
      const a0 = a, a1 = a + (it.v / total) * Math.PI * 2;
      a = a1;
      const big = a1 - a0 > Math.PI ? 1 : 0;
      const rr = hover?.i === k ? R + 4 : R;
      const p = (ang: number, rad: number) => `${cx + Math.cos(ang) * rad},${cy + Math.sin(ang) * rad}`;
      const d = items.length === 1
        ? `M${cx - rr},${cy}a${rr},${rr} 0 1 1 ${rr * 2},0a${rr},${rr} 0 1 1 ${-rr * 2},0M${cx - r0},${cy}a${r0},${r0} 0 1 0 ${r0 * 2},0a${r0},${r0} 0 1 0 ${-r0 * 2},0`
        : `M${p(a0, rr)}A${rr},${rr} 0 ${big} 1 ${p(a1, rr)}L${p(a1, r0)}A${r0},${r0} 0 ${big} 0 ${p(a0, r0)}Z`;
      return <path key={k} d={d} fill={colors[k % colors.length]} stroke={surface} strokeWidth="2" fillRule="evenodd"
        onPointerMove={(e) => { const b = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect(); const f = w / b.width; setHover({ i: k, x: (e.clientX - b.left) * f, y: (e.clientY - b.top) * f }); }}
        onPointerLeave={() => setHover(null)} />;
    });
    const it = hover ? items[hover.i] : null;
    return (
      <div className="cj-chart-svg">
        <svg width={w} height={h} role="img" aria-label={`${chart.title ?? tt("Gráfico circular")}: ${items.map((x) => `${x.name} ${fmt(x.v)}`).join(", ")}`}>
          {title}
          {arcs}
          <text x={cx} y={cy - 2} textAnchor="middle" fontSize="15" fontWeight="600" style={TEXT}>{compact(total)}</text>
          <text x={cx} y={cy + 14} textAnchor="middle" fontSize="10.5" style={MUTED}>{short(s.name, 14)}</text>
          {!chart.noLegend && items.map((x, k) => (
            <g key={k} transform={`translate(${w - pad - legendW + 8},${cy - (items.length * 20) / 2 + k * 20})`}>
              <rect width="10" height="10" rx="2" y="2" fill={colors[k % colors.length]} />
              <text x="16" y="11" fontSize="11.5" style={TEXT}>{short(x.name, Math.floor((legendW - 60) / 6.4))}</text>
              <text x={legendW - 12} y="11" fontSize="11.5" textAnchor="end" style={MUTED}>{Math.round((x.v / total) * 100)} %</text>
            </g>
          ))}
        </svg>
        {it && hover && <div className="cj-tip" style={{ left: Math.min(hover.x + 12, w - 170), top: Math.max(4, hover.y - 40) }}><strong>{it.name}</strong><span><i style={{ background: colors[hover.i % colors.length] }} />{fmt(it.v)} · {((it.v / total) * 100).toLocaleString(loc(), { maximumFractionDigits: 1 })} %</span></div>}
      </div>
    );
  }

  /* ───── Ejes (columnas, barras, líneas, área) ───── */
  const g = geo!;
  const { n, ticks, lo, hi, left, right, top, bottom, horizontal, stacked } = g;
  const val = (v: number) => (horizontal ? left + ((v - lo) / (hi - lo)) * (right - left) : bottom - ((v - lo) / (hi - lo)) * (bottom - top));
  const base = val(Math.max(lo, Math.min(hi, 0)));
  const band = (horizontal ? bottom - top : right - left) / Math.max(1, n);
  const center = (i: number) => (horizontal ? top : left) + band * i + band / 2;
  const k = data.series.length;

  const marks: React.ReactNode[] = [];
  if (chart.type === "column" || chart.type === "bar") {
    const groupW = band * (stacked || k === 1 ? 0.6 : 0.78);
    const barW = stacked ? groupW : Math.max(1, (groupW - 2 * (k - 1)) / k);
    for (let i = 0; i < n; i++) {
      let pos = 0, neg = 0;
      const lastPos = stacked ? data.series.reduce((m, s, j) => ((s.values[i] ?? 0) > 0 ? j : m), -1) : -1;
      const lastNeg = stacked ? data.series.reduce((m, s, j) => ((s.values[i] ?? 0) < 0 ? j : m), -1) : -1;
      data.series.forEach((s, j) => {
        const v = s.values[i];
        if (v === null || v === 0) return;
        const off = stacked ? 0 : j * (barW + 2);
        let a: number, b: number;
        if (stacked) { if (v > 0) { a = val(pos); pos += v; b = val(pos); } else { a = val(neg); neg += v; b = val(neg); } }
        else { a = base; b = val(v); }
        const ends = stacked ? (v > 0 ? (j === lastPos ? "pos" : "none") : (j === lastNeg ? "neg" : "none")) : v > 0 ? "pos" : "neg";
        const start = center(i) - groupW / 2 + off;
        // 2 px de separación entre segmentos apilados
        const gap = stacked && ends === "none" ? 1 : 0;
        const d = horizontal
          ? bar(Math.min(a, b) + (v > 0 ? gap : 0), start, Math.max(0, Math.abs(b - a) - gap), barW, ends === "pos" ? "right" : ends === "neg" ? "left" : "none")
          : bar(start, Math.min(a, b) + (v > 0 ? gap : 0), barW, Math.max(0, Math.abs(b - a) - gap), ends === "pos" ? "top" : ends === "neg" ? "bottom" : "none");
        marks.push(<path key={`${i}-${j}`} d={d} fill={colors[j]} opacity={hover && hover.i !== i ? 0.55 : 1} />);
      });
    }
  } else {
    const acc = new Array(n).fill(0);
    const lines = data.series.map((s, j) => {
      const pts = s.values.map((v, i) => {
        if (v === null) return null;
        const y = stacked ? (acc[i] += v) : v;
        return [center(i), val(y)] as [number, number];
      });
      return { j, pts };
    });
    lines.forEach(({ j, pts }, idx) => {
      const segs: [number, number][][] = [];
      let cur: [number, number][] = [];
      pts.forEach((p) => { if (p) cur.push(p); else if (cur.length) { segs.push(cur); cur = []; } });
      if (cur.length) segs.push(cur);
      segs.forEach((sg, si) => {
        const d = sg.map((p, q) => `${q ? "L" : "M"}${p[0]},${p[1]}`).join("");
        if (chart.type === "area") {
          const under = stacked && idx > 0 ? lines[idx - 1].pts : null;
          const backPts = under ? sg.map((p) => { const i = Math.round((p[0] - left - band / 2) / band); return under[i] ?? [p[0], base]; }).reverse() : null;
          const fillD = backPts ? `${d}${backPts.map((p) => `L${p[0]},${p[1]}`).join("")}Z` : `${d}L${sg[sg.length - 1][0]},${base}L${sg[0][0]},${base}Z`;
          marks.push(<path key={`f${j}-${si}`} d={fillD} fill={colors[j]} opacity={0.22} />);
        }
        marks.push(<path key={`l${j}-${si}`} d={d} fill="none" stroke={colors[j]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />);
      });
      if (n <= 24) pts.forEach((p, i) => p && marks.push(<circle key={`m${j}-${i}`} cx={p[0]} cy={p[1]} r={hover?.i === i ? 5 : 4} fill={colors[j]} stroke={surface} strokeWidth="2" />));
    });
  }

  // etiquetas de categoría (se aclaran si no caben)
  const every = Math.max(1, Math.ceil((horizontal ? 16 : Math.max(...data.categories.map((c) => Math.min(c.length, 12))) * 6.6 + 8) / band));
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const f = w / b.width;
    const x = (e.clientX - b.left) * f, y = (e.clientY - b.top) * f;
    const p = horizontal ? y : x;
    const i = Math.floor((p - (horizontal ? top : left)) / band);
    if (i < 0 || i >= n || x < left - 10 || y > bottom + 10 || y < top - 10) { setHover(null); return; }
    setHover({ i, x, y });
  };

  return (
    <div className="cj-chart-svg">
      <svg width={w} height={h} role="img" aria-label={`${chart.title ?? tt("Gráfico")}: ${data.series.map((s) => s.name).join(", ")}`} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {title}
        {legend}
        {ticks.map((t) => {
          const p = val(t);
          return horizontal
            ? <g key={t}><line x1={p} x2={p} y1={top} y2={bottom} style={{ stroke: "var(--border)" }} strokeWidth={t === 0 ? 1.2 : 1} /><text x={p} y={bottom + 14} textAnchor="middle" fontSize="10.5" style={MUTED}>{compact(t)}</text></g>
            : <g key={t}><line x1={left} x2={right} y1={p} y2={p} style={{ stroke: "var(--border)" }} strokeWidth={t === 0 ? 1.2 : 1} /><text x={left - 6} y={p + 3.5} textAnchor="end" fontSize="10.5" style={MUTED}>{compact(t)}</text></g>;
        })}
        {hover && chart.type !== "column" && chart.type !== "bar" && <line x1={center(hover.i)} x2={center(hover.i)} y1={top} y2={bottom} style={{ stroke: "var(--muted-foreground)" }} strokeDasharray="3 3" />}
        {marks}
        {data.categories.map((c, i) => (i % every === 0
          ? horizontal
            ? <text key={i} x={left - 6} y={center(i) + 4} textAnchor="end" fontSize="10.5" style={MUTED}>{short(c, 16)}</text>
            : <text key={i} x={center(i)} y={bottom + 15} textAnchor="middle" fontSize="10.5" style={MUTED}>{short(c, 12)}</text>
          : null))}
      </svg>
      {hover && (
        <div className="cj-tip" style={{ left: Math.min(hover.x + 14, w - 180), top: Math.max(4, Math.min(hover.y - 20, h - 30 - 18 * k)) }}>
          <strong>{data.categories[hover.i]}</strong>
          {data.series.map((s, j) => <span key={j}><i style={{ background: colors[j] }} />{short(s.name, 18)}<b>{s.values[hover.i] === null ? "—" : fmt(s.values[hover.i] as number)}</b></span>)}
        </div>
      )}
    </div>
  );
}
