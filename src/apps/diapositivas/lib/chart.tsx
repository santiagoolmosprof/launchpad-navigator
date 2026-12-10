/** Gráficos de Clara dibujados en SVG con los colores del tema. */
import type { ChartEl, Theme } from "./model";
import { fontCss } from "./model";

export const seriesColor = (t: Theme, i: number) => t.a[i % 4];

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toLocaleString("es-ES") : String(Math.round(n * 100) / 100));

export function ChartSvg({ el, theme }: { el: ChartEl; theme: Theme }) {
  const { w, h } = el;
  const font = fontCss("@body", theme);
  const fs = Math.max(18, Math.min(30, h / 20));
  const titleH = el.title ? fs * 2 : 0;
  const multi = el.series.length > 1 || el.chart === "pie";
  const legendH = el.legend !== false && multi ? fs * 2 : 0;
  const top = titleH + 10, bottom = h - legendH - fs * 1.8;
  const out: React.ReactNode[] = [];
  if (el.title) out.push(<text key="t" x={w / 2} y={fs * 1.3} textAnchor="middle" fontSize={fs * 1.15} fontWeight={600} fill={theme.ink}>{el.title}</text>);

  if (el.chart === "pie") {
    const vals = (el.series[0]?.values ?? []).map((v) => Math.max(0, v || 0));
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const cy = (top + bottom + fs * 1.8) / 2, r = Math.max(10, Math.min(w / 2 - 20, (bottom + fs * 1.8 - top) / 2 - 6)), ri = r * 0.55;
    let a0 = -Math.PI / 2;
    vals.forEach((v, i) => {
      const a1 = a0 + (v / total) * Math.PI * 2;
      if (v > 0) {
        const large = a1 - a0 > Math.PI ? 1 : 0;
        const p = (a: number, rr: number) => `${w / 2 + Math.cos(a) * rr} ${cy + Math.sin(a) * rr}`;
        const d = v >= total ? `M${p(0, r)}A${r} ${r} 0 1 1 ${p(Math.PI, r)}A${r} ${r} 0 1 1 ${p(0, r)}M${p(0, ri)}A${ri} ${ri} 0 1 0 ${p(Math.PI, ri)}A${ri} ${ri} 0 1 0 ${p(0, ri)}Z`
          : `M${p(a0, r)}A${r} ${r} 0 ${large} 1 ${p(a1, r)}L${p(a1, ri)}A${ri} ${ri} 0 ${large} 0 ${p(a0, ri)}Z`;
        out.push(<path key={`p${i}`} d={d} fill={seriesColor(theme, i)} stroke={theme.bg} strokeWidth={3} fillRule="evenodd" />);
      }
      a0 = a1;
    });
    out.push(<text key="tot" x={w / 2} y={cy + fs * 0.4} textAnchor="middle" fontSize={fs * 1.4} fontWeight={600} fill={theme.ink}>{fmt(total)}</text>);
  } else {
    const all = el.series.flatMap((s) => s.values.map((v) => v || 0));
    const max = niceMax(Math.max(0, ...all)), min = Math.min(0, ...all) < 0 ? -niceMax(-Math.min(...all)) : 0;
    const left = fs * 3.2, right = w - 16;
    const y = (v: number) => bottom - ((v - min) / (max - min || 1)) * (bottom - top);
    for (let i = 0; i <= 4; i++) {
      const v = min + ((max - min) * i) / 4, yy = y(v);
      out.push(<line key={`g${i}`} x1={left} x2={right} y1={yy} y2={yy} stroke={theme.muted} strokeOpacity={v === 0 ? 0.6 : 0.2} strokeWidth={v === 0 ? 2 : 1.5} />);
      out.push(<text key={`gl${i}`} x={left - 10} y={yy + fs * 0.35} textAnchor="end" fontSize={fs * 0.85} fill={theme.muted}>{fmt(v)}</text>);
    }
    const n = Math.max(1, el.labels.length), band = (right - left) / n;
    el.labels.forEach((l, i) => out.push(<text key={`l${i}`} x={left + band * (i + 0.5)} y={bottom + fs * 1.3} textAnchor="middle" fontSize={fs * 0.85} fill={theme.muted}>{l}</text>));
    if (el.chart === "bar") {
      const k = el.series.length, gw = band * 0.7, bw = Math.max(2, gw / k - 4);
      el.series.forEach((s, si) => s.values.forEach((v, i) => {
        const x = left + band * i + (band - gw) / 2 + si * (gw / k) + 2, y0 = y(0), y1 = y(v || 0);
        const r = Math.min(8, bw / 2, Math.abs(y0 - y1));
        const top1 = Math.min(y0, y1), hh = Math.abs(y0 - y1);
        out.push(v >= 0
          ? <path key={`b${si}-${i}`} d={`M${x} ${top1 + hh}V${top1 + r}Q${x} ${top1} ${x + r} ${top1}H${x + bw - r}Q${x + bw} ${top1} ${x + bw} ${top1 + r}V${top1 + hh}Z`} fill={seriesColor(theme, si)} />
          : <rect key={`b${si}-${i}`} x={x} y={top1} width={bw} height={hh} fill={seriesColor(theme, si)} />);
      }));
    } else {
      el.series.forEach((s, si) => {
        const pts = s.values.map((v, i) => `${left + band * (i + 0.5)},${y(v || 0)}`);
        out.push(<polyline key={`ln${si}`} points={pts.join(" ")} fill="none" stroke={seriesColor(theme, si)} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />);
        s.values.forEach((v, i) => out.push(<circle key={`d${si}-${i}`} cx={left + band * (i + 0.5)} cy={y(v || 0)} r={8} fill={seriesColor(theme, si)} stroke={theme.bg} strokeWidth={3} />));
      });
    }
  }
  if (legendH) {
    const names = el.chart === "pie" ? el.labels : el.series.map((s) => s.name);
    const widths = names.map((n) => fs * 1.6 + n.length * fs * 0.55 + fs);
    let x = (w - widths.reduce((a, b) => a + b, 0)) / 2;
    names.forEach((n, i) => {
      out.push(<rect key={`lg${i}`} x={x} y={h - legendH / 2 - fs * 0.4} width={fs * 0.8} height={fs * 0.8} rx={fs * 0.2} fill={seriesColor(theme, i)} />);
      out.push(<text key={`lt${i}`} x={x + fs * 1.2} y={h - legendH / 2 + fs * 0.35} fontSize={fs * 0.9} fill={theme.ink}>{n}</text>);
      x += widths[i];
    });
  }
  return <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ fontFamily: font, overflow: "visible" }}>{out}</svg>;
}
