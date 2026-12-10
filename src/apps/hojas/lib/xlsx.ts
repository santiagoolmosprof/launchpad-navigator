/**
 * Importar y exportar XLSX (Office Open XML) y CSV.
 * - Exporta fórmulas (en inglés, como las guarda Excel) con su último valor, formatos de número,
 *   bordes, fuentes, notas, filas y columnas ocultas, color de pestaña, configuración de página,
 *   nombres definidos y gráficos (DrawingML); y los importa de vuelta. Además, formatos de
 *   número, negrita, cursiva, colores, alineación, anchos de columna y paneles inmovilizados.
 * - Importa valores, fórmulas, textos compartidos, formatos de número básicos, negrita,
 *   cursiva, colores de texto y fondo, alineación y anchos.
 */
import JSZip from "jszip";
import { Calc, FErr, fromExcelFormula, toExcelFormula, translate, type Scalar } from "./formula";
import { DEFAULT_H, DEFAULT_W, blankSheet, colName, colW, key, newChartId, newRuleId, parseAddr, parseRange, rectAddr, rowH, unkey, type BorderLine, type CellStyle, type Chart, type ChartType, type PrintSetup, type CondRule, type CondStyle, type CondType, type NumFmt, type Sheet, type Validation, type ValidType, type Workbook } from "./model";
import { columnValues, filterRange, hiddenRows } from "./features";
import { editText, parseInput } from "./format";
import { NAMED_CODES } from "./numfmt";
import { chartData } from "./chart";

// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x08\x0b\x0c\x0e-\x1f]/g;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(CONTROL, "");
const argb = (hex?: string) => (hex ? `FF${hex.replace("#", "").toUpperCase().padEnd(6, "0").slice(0, 6)}` : undefined);

/* ───────────── Exportar ───────────── */

const FMT_CODE: Record<NumFmt, (dec?: number) => { id: number; code?: string }> = {
  general: (d) => (d === undefined ? { id: 0 } : { id: 0, code: d === 0 ? "0" : `0.${"0".repeat(d)}` }),
  number: (d = 2) => (d === 2 ? { id: 4 } : { id: 0, code: d === 0 ? "#,##0" : `#,##0.${"0".repeat(d)}` }),
  currency: (d = 2) => ({ id: 0, code: `#,##0${d ? `.${"0".repeat(d)}` : ""}\\ "€"` }),
  percent: (d = 0) => (d === 0 ? { id: 9 } : d === 2 ? { id: 10 } : { id: 0, code: `0.${"0".repeat(d)}%` }),
  date: () => ({ id: 0, code: "dd/mm/yyyy" }),
  text: () => ({ id: 49 }),
  time: () => ({ id: 0, code: NAMED_CODES.time }),
  datetime: () => ({ id: 0, code: NAMED_CODES.datetime }),
  scientific: (d) => ({ id: 0, code: d === undefined ? NAMED_CODES.scientific : `0${d ? `.${"0".repeat(d)}` : ""}E+00` }),
  fraction: () => ({ id: 0, code: NAMED_CODES.fraction }),
  accounting: () => ({ id: 0, code: NAMED_CODES.accounting }),
  custom: () => ({ id: 0 }),
};

class Styles {
  fonts = ['<font><sz val="11"/><name val="Calibri"/></font>'];
  fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  borders = ["<border><left/><right/><top/><bottom/><diagonal/></border>", '<border><left/><right/><top/><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border>'];
  numFmts: string[] = [];
  xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  dxfs: string[] = [];
  /** Formato diferencial para el formato condicional. */
  dxf(st: CondStyle = {}): number {
    const font = st.b || st.color ? `<font>${st.b ? "<b/>" : ""}${st.color ? `<color rgb="${argb(st.color)}"/>` : ""}</font>` : "";
    const fill = st.bg ? `<fill><patternFill patternType="solid"><fgColor rgb="${argb(st.bg)}"/><bgColor rgb="${argb(st.bg)}"/></patternFill></fill>` : "";
    return this.idx(this.dxfs, `<dxf>${font}${fill}</dxf>`);
  }
  private idx(list: string[], v: string) { let i = list.indexOf(v); if (i < 0) i = list.push(v) - 1; return i; }
  of(st?: CellStyle): number {
    if (!st) return 0;
    const font = `<font>${st.b ? "<b/>" : ""}${st.i ? "<i/>" : ""}${st.u ? "<u/>" : ""}${st.s ? "<strike/>" : ""}<sz val="${st.fs ?? 11}"/>${st.color ? `<color rgb="${argb(st.color)}"/>` : ""}<name val="${st.ff === "serif" ? "Cambria" : st.ff === "mono" ? "Consolas" : "Calibri"}"/></font>`;
    const fontId = this.idx(this.fonts, font);
    const fillId = st.bg ? this.idx(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="${argb(st.bg)}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const bd = st.bd ?? (st.border ? { b: "thin" } : undefined);
    const side = (tag: string, line?: BorderLine) => { if (!line) return `<${tag}/>`; const [k, c] = line.split(" "); return `<${tag} style="${k}"><color rgb="${argb(c ?? "#000000")}"/></${tag}>`; };
    const borderId = bd && (bd.t || bd.r || bd.b || bd.l) ? this.idx(this.borders, `<border>${side("left", bd.l)}${side("right", bd.r)}${side("top", bd.t)}${side("bottom", bd.b)}<diagonal/></border>`) : 0;
    const f = st.fmt === "custom" && st.code ? { id: 0, code: st.code } : FMT_CODE[st.fmt ?? "general"](st.dec);
    let numId = f.id;
    if (f.code) { let i = this.numFmts.indexOf(f.code); if (i < 0) i = this.numFmts.push(f.code) - 1; numId = 164 + i; }
    const va = st.va === "top" ? "top" : st.va === "middle" ? "center" : st.wrap ? "top" : "";
    const align = st.align || st.wrap || va ? `<alignment${st.align ? ` horizontal="${st.align}"` : ""}${va ? ` vertical="${va}"` : ""}${st.wrap ? ' wrapText="1"' : ""}/>` : "";
    const xf = `<xf numFmtId="${numId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"${numId ? ' applyNumberFormat="1"' : ""}${fontId ? ' applyFont="1"' : ""}${fillId ? ' applyFill="1"' : ""}${borderId ? ' applyBorder="1"' : ""}${align ? ' applyAlignment="1">' + align + "</xf>" : "/>"}`;
    return this.idx(this.xfs, xf);
  }
  xml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${this.numFmts.length ? `<numFmts count="${this.numFmts.length}">${this.numFmts.map((c, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(c)}"/>`).join("")}</numFmts>` : ""}<fonts count="${this.fonts.length}">${this.fonts.join("")}</fonts><fills count="${this.fills.length}">${this.fills.join("")}</fills><borders count="${this.borders.length}">${this.borders.join("")}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${this.xfs.length}">${this.xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="${this.dxfs.length}">${this.dxfs.join("")}</dxfs></styleSheet>`;
  }
}

function cellXml(ref: string, raw: string, val: Scalar, s: number) {
  const sa = s ? ` s="${s}"` : "";
  if (raw.startsWith("=") && raw.length > 1) {
    const f = `<f>${esc(toExcelFormula(raw))}</f>`;
    if (val instanceof FErr) return `<c r="${ref}"${sa} t="e">${f}<v>${esc(val.code)}</v></c>`;
    if (typeof val === "number") return `<c r="${ref}"${sa}>${f}<v>${val}</v></c>`;
    if (typeof val === "boolean") return `<c r="${ref}"${sa} t="b">${f}<v>${val ? 1 : 0}</v></c>`;
    return `<c r="${ref}"${sa} t="str">${f}<v>${esc(String(val ?? ""))}</v></c>`;
  }
  if (val === null) return `<c r="${ref}"${sa}/>`;
  if (typeof val === "number") return `<c r="${ref}"${sa}><v>${val}</v></c>`;
  if (typeof val === "boolean") return `<c r="${ref}"${sa} t="b"><v>${val ? 1 : 0}</v></c>`;
  if (val instanceof FErr) return `<c r="${ref}"${sa} t="e"><v>${esc(val.code)}</v></c>`;
  return `<c r="${ref}"${sa} t="inlineStr"><is><t xml:space="preserve">${esc(val)}</t></is></c>`;
}

/** Partes extra de una hoja: gráficos (dibujo) y notas (comentarios + VML). */
type SheetParts = { drawing?: string; charts: string[]; comments?: string; vml?: string };

function sheetXml(sh: Sheet, si: number, calc: Calc, styles: Styles, parts: SheetParts) {
  const byRow = new Map<number, number[]>();
  for (const k of Object.keys(sh.cells)) { const [r, c] = unkey(k); if (!byRow.has(r)) byRow.set(r, []); byRow.get(r)!.push(c); }
  const hidden = hiddenRows(sh, si, calc);
  for (const r of sh.hideR ?? []) hidden.add(r);
  for (const r of hidden) if (!byRow.has(r)) byRow.set(r, []);
  for (const r of Object.keys(sh.rowH).map(Number)) if (!byRow.has(r)) byRow.set(r, []);
  const rows = [...byRow.keys()].sort((a, b) => a - b).map((r) => {
    const cs = byRow.get(r)!.sort((a, b) => a - b);
    const h = (sh.rowH[r] ? ` ht="${(sh.rowH[r] * 0.75).toFixed(2)}" customHeight="1"` : "") + (hidden.has(r) ? ' hidden="1"' : "");
    return `<row r="${r + 1}"${h}>${cs.map((c) => { const cell = sh.cells[key(r, c)]; return cellXml(`${colName(c)}${r + 1}`, cell.v, calc.value(si, r, c), styles.of(cell.st)); }).join("")}</row>`;
  }).join("");
  const hc = new Set(sh.hideC ?? []);
  const colIds = [...new Set([...Object.keys(sh.colW).map(Number), ...hc])].sort((a, b) => a - b);
  const cols = colIds.map((c) => `<col min="${c + 1}" max="${c + 1}" width="${((sh.colW[c] ?? 100) / 7).toFixed(2)}"${sh.colW[c] ? ' customWidth="1"' : ""}${hc.has(c) ? ' hidden="1"' : ""}/>`).join("");
  const fr = sh.freezeR ?? 0, fc = sh.freezeC ?? 0;
  const pane = fr || fc ? `<pane${fc ? ` xSplit="${fc}"` : ""}${fr ? ` ySplit="${fr}"` : ""} topLeftCell="${colName(fc)}${fr + 1}" activePane="${fr && fc ? "bottomRight" : fr ? "bottomLeft" : "topRight"}" state="frozen"/>` : "";
  const ps: PrintSetup = sh.print ?? {};
  const fit = ps.fit && ps.fit !== "none";
  const sheetPr = sh.tab || fit ? `<sheetPr>${sh.tab ? `<tabColor rgb="${argb(sh.tab)}"/>` : ""}${fit ? '<pageSetUpPr fitToPage="1"/>' : ""}</sheetPr>` : "";
  const m = ps.margins === "narrow" ? [0.25, 0.75] : ps.margins === "wide" ? [1, 1] : [0.7, 0.75];
  const hf = (t: string) => `&amp;C${esc(t).replace(/\{(página|page)\}/gi, "&amp;P").replace(/\{(páginas|pages)\}/gi, "&amp;N")}`;
  const printXml = (ps.grid || ps.headings || ps.center ? `<printOptions${ps.center ? ' horizontalCentered="1"' : ""}${ps.headings ? ' headings="1"' : ""}${ps.grid ? ' gridLines="1"' : ""}/>` : "")
    + `<pageMargins left="${m[0]}" right="${m[0]}" top="${m[1]}" bottom="${m[1]}" header="0.3" footer="0.3"/>`
    + `<pageSetup paperSize="9"${ps.landscape ? ' orientation="landscape"' : ""}${fit ? ` fitToWidth="1" fitToHeight="${ps.fit === "page" ? 1 : 0}"` : ""}/>`
    + (ps.header || ps.footer ? `<headerFooter>${ps.header ? `<oddHeader>${hf(ps.header)}</oddHeader>` : ""}${ps.footer ? `<oddFooter>${hf(ps.footer)}</oddFooter>` : ""}</headerFooter>` : "");
  let rid = 0;
  const drawing = parts.drawing ? `<drawing r:id="rId${++rid}"/>` : "";
  const legacy = parts.vml ? `<legacyDrawing r:id="rId${rid + 2}"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${sheetPr}<sheetViews><sheetView workbookViewId="0"${si === 0 ? ' tabSelected="1"' : ""}>${pane}</sheetView></sheetViews><sheetFormatPr defaultColWidth="${(DEFAULT_W / 7).toFixed(2)}" defaultRowHeight="${(DEFAULT_H * 0.75).toFixed(2)}" customHeight="1"/>${cols ? `<cols>${cols}</cols>` : ""}<sheetData>${rows}</sheetData>${extrasXml(sh, si, calc, styles)}${printXml}${drawing}${legacy}</worksheet>`;
}

/* ───────────── Notas (comentarios) ───────────── */

function commentParts(sh: Sheet): { comments: string; vml: string } | null {
  const notes = Object.entries(sh.cells).filter(([, c]) => c.n).map(([k, c]) => ({ pos: unkey(k), text: c.n! }));
  if (!notes.length) return null;
  const comments = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><authors><author>Gremio</author></authors><commentList>${notes.map((n) => `<comment ref="${colName(n.pos[1])}${n.pos[0] + 1}" authorId="0"><text><r><t xml:space="preserve">${esc(n.text)}</t></r></text></comment>`).join("")}</commentList></comments>`;
  const vml = `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><o:shapelayout v:ext="edit"><o:idmap v:ext="edit" data="1"/></o:shapelayout><v:shapetype id="_x0000_t202" coordsize="21600,21600" o:spt="202" path="m,l,21600r21600,l21600,xe"><v:stroke joinstyle="miter"/><v:path gradientshapeok="t" o:connecttype="rect"/></v:shapetype>${notes.map((n, i) => `<v:shape id="_x0000_s${1025 + i}" type="#_x0000_t202" style="position:absolute;margin-left:80pt;margin-top:2pt;width:140pt;height:60pt;z-index:${i + 1};visibility:hidden" fillcolor="#ffffe1" o:insetmode="auto"><v:fill color2="#ffffe1"/><v:shadow on="t" color="black" obscured="t"/><v:path o:connecttype="none"/><v:textbox style="mso-direction-alt:auto"><div style="text-align:left"></div></v:textbox><x:ClientData ObjectType="Note"><x:MoveWithCells/><x:SizeWithCells/><x:Anchor>${n.pos[1] + 1}, 15, ${n.pos[0]}, 2, ${n.pos[1] + 3}, 15, ${n.pos[0] + 4}, 2</x:Anchor><x:AutoFill>False</x:AutoFill><x:Row>${n.pos[0]}</x:Row><x:Column>${n.pos[1]}</x:Column></x:ClientData></v:shape>`).join("")}</xml>`;
  return { comments, vml };
}

/* ───────────── Gráficos (DrawingML) ───────────── */

/** Celda y desplazamiento (EMU) para una posición en píxeles. */
function anchorAt(sh: Sheet, x: number, y: number) {
  let c = 0, px = x; while (c < 16000 && px >= colW(sh, c)) { px -= colW(sh, c); c++; }
  let r = 0, py = y; while (r < 1000000 && py >= rowH(sh, r)) { py -= rowH(sh, r); r++; }
  return `<xdr:col>${c}</xdr:col><xdr:colOff>${Math.round(px * 9525)}</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>${Math.round(py * 9525)}</xdr:rowOff>`;
}

function chartXml(chart: Chart, sh: Sheet, si: number, calc: Calc, sheetName: string): string | null {
  const data = chartData(chart, sh, si, calc);
  const q = parseRange(chart.range);
  if (!data || !q) return null;
  const sn = `'${sheetName.replace(/'/g, "''")}'`;
  const { header, catCol } = data.layout;
  const abs = (r: number, c: number) => `$${colName(c)}$${r + 1}`;
  // índices dentro de la matriz (filas = categorías) → celdas reales
  const cell = (row: number, col: number) => (chart.byRow ? [q.r0 + col, q.c0 + row] : [q.r0 + row, q.c0 + col]) as [number, number];
  const n = data.categories.length, b0 = header ? 1 : 0;
  const range = (a: [number, number], z: [number, number]) => `${sn}!${abs(a[0], a[1])}:${abs(z[0], z[1])}`;
  const strCache = (list: string[]) => `<c:strCache><c:ptCount val="${list.length}"/>${list.map((t, i) => `<c:pt idx="${i}"><c:v>${esc(t)}</c:v></c:pt>`).join("")}</c:strCache>`;
  const numCache = (list: (number | null)[]) => `<c:formatCode>General</c:formatCode><c:ptCount val="${list.length}"/>${list.map((v, i) => (v === null ? "" : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)).join("")}`;
  const cat = catCol ? `<c:cat><c:strRef><c:f>${range(cell(b0, 0), cell(b0 + n - 1, 0))}</c:f>${strCache(data.categories)}</c:strRef></c:cat>` : `<c:cat><c:strLit>${strCache(data.categories).replace(/^<c:strCache>|<\/c:strCache>$/g, "")}</c:strLit></c:cat>`;
  const pie = chart.type === "pie";
  const palette = ["2F6BC4", "E5732E", "00A88A", "E2A300", "D86C9C", "2E8A2A", "6A52C9", "D2403A"];
  const series = (pie ? data.series.slice(0, 1) : data.series).map((s, i) => {
    const tx = header && s.idx !== undefined ? `<c:tx><c:strRef><c:f>${range(cell(0, s.idx), cell(0, s.idx))}</c:f>${strCache([s.name])}</c:strRef></c:tx>` : `<c:tx><c:v>${esc(s.name)}</c:v></c:tx>`;
    const val = s.idx !== undefined ? `<c:val><c:numRef><c:f>${range(cell(b0, s.idx), cell(b0 + n - 1, s.idx))}</c:f><c:numCache>${numCache(s.values)}</c:numCache></c:numRef></c:val>` : `<c:val><c:numLit>${numCache(s.values)}</c:numLit></c:val>`;
    const fill = `<a:solidFill><a:srgbClr val="${palette[i % 8]}"/></a:solidFill>`;
    const sp = chart.type === "line" ? `<c:spPr><a:ln w="28575" cap="rnd"><a:solidFill><a:srgbClr val="${palette[i % 8]}"/></a:solidFill><a:round/></a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>` : pie ? "" : `<c:spPr>${fill}</c:spPr>`;
    const dpts = pie ? data.categories.map((_, j) => `<c:dPt><c:idx val="${j}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${palette[j % 8]}"/></a:solidFill><a:ln w="19050"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>`).join("") : "";
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${tx}${sp}${dpts}${cat}${val}${chart.type === "line" ? '<c:smooth val="0"/>' : ""}</c:ser>`;
  }).join("");
  const grouping = chart.stacked ? "stacked" : chart.type === "line" ? "standard" : "clustered";
  const axes = '<c:axId val="500"/><c:axId val="501"/>';
  const body: Record<ChartType, string> = {
    column: `<c:barChart><c:barDir val="col"/><c:grouping val="${grouping}"/><c:varyColors val="0"/>${series}<c:gapWidth val="60"/>${chart.stacked ? '<c:overlap val="100"/>' : ""}${axes}</c:barChart>`,
    bar: `<c:barChart><c:barDir val="bar"/><c:grouping val="${grouping}"/><c:varyColors val="0"/>${series}<c:gapWidth val="60"/>${chart.stacked ? '<c:overlap val="100"/>' : ""}${axes}</c:barChart>`,
    line: `<c:lineChart><c:grouping val="${chart.stacked ? "stacked" : "standard"}"/><c:varyColors val="0"/>${series}<c:marker val="1"/>${axes}</c:lineChart>`,
    area: `<c:areaChart><c:grouping val="${chart.stacked ? "stacked" : "standard"}"/><c:varyColors val="0"/>${series}${axes}</c:areaChart>`,
    pie: `<c:doughnutChart><c:varyColors val="1"/>${series}<c:firstSliceAng val="0"/><c:holeSize val="58"/></c:doughnutChart>`,
  };
  const grid = '<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E6E3DA"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>';
  const txt = '<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="5F5D55"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="es-ES"/></a:p></c:txPr>';
  const noLine = '<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>';
  const horiz = chart.type === "bar";
  const axesXml = pie ? "" : `<c:catAx><c:axId val="500"/><c:scaling><c:orientation val="${horiz ? "maxMin" : "minMax"}"/></c:scaling><c:delete val="0"/><c:axPos val="${horiz ? "l" : "b"}"/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="BDB9AE"/></a:solidFill></a:ln></c:spPr>${txt}<c:crossAx val="501"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx><c:valAx><c:axId val="501"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${horiz ? "b" : "l"}"/>${grid}<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${noLine}${txt}<c:crossAx val="500"/><c:crosses val="${horiz ? "max" : "autoZero"}"/><c:crossBetween val="between"/></c:valAx>`;
  const legend = !chart.noLegend && (pie || data.series.length > 1) ? `<c:legend><c:legendPos val="${pie ? "r" : "t"}"/><c:overlay val="0"/>${txt}</c:legend>` : "";
  const title = chart.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200" b="1"/></a:pPr><a:r><a:rPr lang="es-ES" sz="1200" b="1"><a:solidFill><a:srgbClr val="1E1E1C"/></a:solidFill></a:rPr><a:t>${esc(chart.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` : '<c:autoTitleDeleted val="1"/>';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart>${title}<c:plotArea><c:layout/>${body[chart.type]}${axesXml}</c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="6350"><a:solidFill><a:srgbClr val="E6E3DA"/></a:solidFill></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="es-ES"/></a:p></c:txPr></c:chartSpace>`;
}

function xlOperand(a: string | undefined): string {
  const t = (a ?? "").trim();
  if (!t) return "0";
  if (t.startsWith("=")) return toExcelFormula(t).slice(1);
  const v = parseInput(t, undefined).v;
  return /^-?\d+(\.\d+)?(e-?\d+)?$/i.test(v) ? v : `"${t.replace(/"/g, '""')}"`;
}

const CELL_IS: Partial<Record<CondType, string>> = { gt: "greaterThan", lt: "lessThan", between: "between", eq: "equal", neq: "notEqual" };
const VALID_XL: Record<ValidType, string> = { list: "list", number: "decimal", integer: "whole", date: "date", length: "textLength" };

/** Filtro, celdas combinadas, formato condicional y validación (en el orden que exige el esquema). */
function extrasXml(sh: Sheet, si: number, calc: Calc, styles: Styles) {
  let out = "";
  const fq = filterRange(sh);
  if (fq && sh.filter) {
    const cols = Object.entries(sh.filter.hide).filter(([, v]) => v.length).map(([off, hide]) => {
      const set = new Set(hide);
      const vals = columnValues(sh, si, calc, fq.c0 + Number(off)).filter((v) => !set.has(v.text));
      return `<filterColumn colId="${off}"><filters${vals.some((v) => v.text === "") ? ' blank="1"' : ""}>${vals.filter((v) => v.text !== "").map((v) => `<filter val="${esc(v.text)}"/>`).join("")}</filters></filterColumn>`;
    }).join("");
    out += `<autoFilter ref="${rectAddr(fq)}">${cols}</autoFilter>`;
  }
  const merges = (sh.merges ?? []).filter((m) => parseRange(m));
  if (merges.length) out += `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`;
  (sh.cond ?? []).forEach((r, i) => {
    const q = parseRange(r.range);
    if (!q) return;
    const tl = `${colName(q.c0)}${q.r0 + 1}`;
    const pr = ` priority="${i + 1}"`;
    const d = () => ` dxfId="${styles.dxf(r.style)}"`;
    const needle = (r.a ?? "").replace(/"/g, '""');
    let rule = "";
    if (CELL_IS[r.type]) rule = `<cfRule type="cellIs"${d()}${pr} operator="${CELL_IS[r.type]}"><formula>${esc(xlOperand(r.a))}</formula>${r.type === "between" ? `<formula>${esc(xlOperand(r.b))}</formula>` : ""}</cfRule>`;
    else if (r.type === "contains") rule = `<cfRule type="containsText"${d()}${pr} operator="containsText" text="${esc(r.a ?? "")}"><formula>${esc(`NOT(ISERROR(SEARCH("${needle}",${tl})))`)}</formula></cfRule>`;
    else if (r.type === "notContains") rule = `<cfRule type="notContainsText"${d()}${pr} operator="notContains" text="${esc(r.a ?? "")}"><formula>${esc(`ISERROR(SEARCH("${needle}",${tl}))`)}</formula></cfRule>`;
    else if (r.type === "blank") rule = `<cfRule type="containsBlanks"${d()}${pr}><formula>LEN(TRIM(${tl}))=0</formula></cfRule>`;
    else if (r.type === "notBlank") rule = `<cfRule type="notContainsBlanks"${d()}${pr}><formula>LEN(TRIM(${tl}))&gt;0</formula></cfRule>`;
    else if (r.type === "dup") rule = `<cfRule type="duplicateValues"${d()}${pr}/>`;
    else if (r.type === "unique") rule = `<cfRule type="uniqueValues"${d()}${pr}/>`;
    else if (r.type === "top" || r.type === "bottom") rule = `<cfRule type="top10"${d()}${pr} rank="${Math.max(1, Math.floor(Number(r.a) || 10))}"${r.type === "bottom" ? ' bottom="1"' : ""}/>`;
    else if (r.type === "above" || r.type === "below") rule = `<cfRule type="aboveAverage"${d()}${pr}${r.type === "below" ? ' aboveAverage="0"' : ""}/>`;
    else if (r.type === "scale") {
      const c = r.colors?.length ? r.colors : ["#F8696B", "#FFEB84", "#63BE7B"];
      rule = `<cfRule type="colorScale"${pr}><colorScale><cfvo type="min"/>${c.length > 2 ? '<cfvo type="percentile" val="50"/>' : ""}<cfvo type="max"/>${c.map((x) => `<color rgb="${argb(x)}"/>`).join("")}</colorScale></cfRule>`;
    } else if (r.type === "bar") rule = `<cfRule type="dataBar"${pr}><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="${argb(r.colors?.[0] ?? "#2F6BC4")}"/></dataBar></cfRule>`;
    if (rule) out += `<conditionalFormatting sqref="${rectAddr(q)}">${rule}</conditionalFormatting>`;
  });
  const valid = (sh.valid ?? []).filter((v) => parseRange(v.range));
  if (valid.length) {
    out += `<dataValidations count="${valid.length}">${valid.map((v) => {
      const err = ` showErrorMessage="1" errorStyle="${v.strict ? "stop" : "warning"}"${v.msg ? ` error="${esc(v.msg)}"` : ""}`;
      if (v.type === "list") {
        const src = (v.list ?? "").trim();
        const f1 = src.startsWith("=") ? toExcelFormula(src).slice(1) : `"${src.split(/[;,]/).map((x) => x.trim()).filter(Boolean).join(",").replace(/"/g, '""')}"`;
        return `<dataValidation type="list" allowBlank="1"${err} sqref="${v.range}"><formula1>${esc(f1)}</formula1></dataValidation>`;
      }
      const op = v.min && v.max ? "between" : v.min ? "greaterThanOrEqual" : "lessThanOrEqual";
      const f1 = xlOperand(v.min || v.max), f2 = v.min && v.max ? `<formula2>${esc(xlOperand(v.max))}</formula2>` : "";
      return `<dataValidation type="${VALID_XL[v.type]}" operator="${op}" allowBlank="1"${err} sqref="${v.range}"><formula1>${esc(f1)}</formula1>${f2}</dataValidation>`;
    }).join("")}</dataValidations>`;
  }
  return out;
}

/** Nombre oculto que Excel espera junto a un autofiltro. */
/** Nombres definidos: los del libro, el rango del filtro, el área de impresión y las filas que se repiten. */
function definedNames(book: Workbook, names: string[]) {
  const q = (i: number) => `'${names[i].replace(/'/g, "''")}'`;
  const defs: string[] = [];
  for (const [n, ref] of Object.entries(book.names ?? {}).sort(([a], [b]) => a.localeCompare(b))) defs.push(`<definedName name="${esc(n)}">${esc(toExcelFormula(ref.startsWith("=") ? ref : `=${ref}`).replace(/^=/, ""))}</definedName>`);
  book.sheets.forEach((s, i) => {
    const fq = filterRange(s);
    if (fq) defs.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${q(i)}!$${colName(fq.c0)}$${fq.r0 + 1}:$${colName(fq.c1)}$${fq.r1 + 1}</definedName>`);
    const pa = s.print?.area && parseRange(s.print.area);
    if (pa) defs.push(`<definedName name="_xlnm.Print_Area" localSheetId="${i}">${q(i)}!$${colName(pa.c0)}$${pa.r0 + 1}:$${colName(pa.c1)}$${pa.r1 + 1}</definedName>`);
    if (s.print?.repeat) { const r0 = pa ? pa.r0 : 0; defs.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${q(i)}!$${r0 + 1}:$${r0 + s.print.repeat}</definedName>`); }
  });
  return defs.length ? `<definedNames>${defs.join("")}</definedNames>` : "";
}

export async function exportXlsx(book: Workbook): Promise<Blob> {
  return (await buildXlsx(book)).generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", compression: "DEFLATE" });
}

export async function buildXlsx(book: Workbook): Promise<JSZip> {
  const calc = new Calc(book);
  const styles = new Styles();
  const zip = new JSZip();
  const names = book.sheets.map((s) => esc(s.name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31) || "Hoja"));
  const rawNames = book.sheets.map((s) => s.name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31) || "Hoja");
  const ct: string[] = [];
  let chartN = 0, drawN = 0, comN = 0;
  const sheets = book.sheets.map((s, i) => {
    const parts: SheetParts = { charts: [] };
    const rels: string[] = [];
    // gráficos
    const charts = (s.charts ?? []).map((c) => ({ c, xml: chartXml(c, s, i, calc, rawNames[i]) })).filter((x) => x.xml);
    if (charts.length) {
      const d = ++drawN;
      const anchors = charts.map(({ c, xml }, j) => {
        const n = ++chartN;
        zip.file(`xl/charts/chart${n}.xml`, xml!);
        ct.push(`<Override PartName="/xl/charts/chart${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
        parts.charts.push(`<Relationship Id="rId${j + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${n}.xml"/>`);
        return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from>${anchorAt(s, c.x, c.y)}</xdr:from><xdr:to>${anchorAt(s, c.x + c.w, c.y + c.h)}</xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${j + 2}" name="${esc(c.title || `Gráfico ${j + 1}`)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId${j + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
      }).join("");
      zip.file(`xl/drawings/drawing${d}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${anchors}</xdr:wsDr>`);
      zip.file(`xl/drawings/_rels/drawing${d}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${parts.charts.join("")}</Relationships>`);
      ct.push(`<Override PartName="/xl/drawings/drawing${d}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
      parts.drawing = `drawing${d}.xml`;
      rels.push(`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${d}.xml"/>`);
    }
    // notas
    const com = commentParts(s);
    if (com) {
      const n = ++comN;
      zip.file(`xl/comments${n}.xml`, com.comments);
      zip.file(`xl/drawings/vmlDrawing${n}.vml`, com.vml);
      ct.push(`<Override PartName="/xl/comments${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/>`);
      parts.vml = `vmlDrawing${n}.vml`;
      const base = parts.drawing ? 1 : 0;
      rels.push(`<Relationship Id="rId${base + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="../comments${n}.xml"/>`);
      rels.push(`<Relationship Id="rId${base + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing" Target="../drawings/vmlDrawing${n}.vml"/>`);
    }
    if (rels.length) zip.file(`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`);
    return sheetXml(s, i, calc, styles, parts);
  });
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}${ct.join("")}</Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${definedNames(book, rawNames)}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  sheets.forEach((x, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, x));
  zip.file("xl/styles.xml", styles.xml());
  return zip;
}

/* ───────────── Importar ───────────── */

const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const parseXml = (s: string) => new DOMParser().parseFromString(s, "application/xml");
const kids = (el: Element | Document, name: string) => Array.from(el.getElementsByTagNameNS(NS, name));
const text = (el: Element | undefined | null) => (el ? Array.from(el.getElementsByTagNameNS(NS, "t")).map((t) => t.textContent ?? "").join("") : "");
const hex = (el: Element | null | undefined) => { const rgb = el?.getAttribute("rgb"); return rgb && rgb.length >= 6 ? `#${rgb.slice(-6)}` : undefined; };

function fmtFromCode(id: number, code?: string): CellStyle {
  if (id === 9) return { fmt: "percent", dec: 0 };
  if (id === 10) return { fmt: "percent", dec: 2 };
  if (id === 4 || id === 3) return { fmt: "number", dec: id === 4 ? 2 : 0 };
  if (id === 2) return { dec: 2 };
  if (id === 1) return { dec: 0 };
  if (id === 49) return { fmt: "text" };
  if (id === 11 || id === 48) return { fmt: "scientific" };
  if (id === 12 || id === 13) return { fmt: "fraction" };
  if (id >= 18 && id <= 21) return { fmt: "time" };
  if (id === 22) return { fmt: "datetime" };
  if ((id >= 14 && id <= 17) || (id >= 45 && id <= 47)) return { fmt: "date" };
  if (!code || /^general$/i.test(code)) return {};
  // Los códigos sencillos se convierten en los formatos rápidos; el resto se conserva tal cual
  const dec = (m: RegExpExecArray | null) => (m?.[1] ? m[1].length - 1 : 0);
  let m: RegExpExecArray | null;
  if ((m = /^0(\.0+)?$/.exec(code))) return { dec: dec(m) };
  if ((m = /^#,##0(\.0+)?$/.exec(code))) return { fmt: "number", dec: dec(m) };
  if ((m = /^0(\.0+)?%$/.exec(code))) return { fmt: "percent", dec: dec(m) };
  if ((m = /^#,##0(\.0+)?\\?\s?"?€"?$/.exec(code))) return { fmt: "currency", dec: dec(m) };
  if (/^d{1,2}[/-]m{1,2}[/-]y{2,4}$/i.test(code)) return { fmt: "date" };
  if (code === NAMED_CODES.time || /^h{1,2}:mm(:ss)?$/i.test(code)) return { fmt: "time" };
  if (code === NAMED_CODES.datetime) return { fmt: "datetime" };
  if (code === NAMED_CODES.accounting) return { fmt: "accounting" };
  return { fmt: "custom", code };
}

/** Lee los gráficos de un dibujo: tipo, título, rango (de las referencias de sus series) y posición. */
async function importCharts(read: (p: string) => Promise<string | null>, drawingPath: string, resolve: (base: string, t: string) => string, sh: Sheet): Promise<Chart[]> {
  const xml = await read(drawingPath);
  if (!xml) return [];
  const doc = parseXml(xml);
  const rels = parseXml((await read(drawingPath.replace(/([^/]+)$/, "_rels/$1.rels"))) ?? "<Relationships/>");
  const target = new Map(Array.from(rels.getElementsByTagName("Relationship")).map((r) => [r.getAttribute("Id"), resolve(drawingPath, r.getAttribute("Target") ?? "")]));
  const XDR = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing", C = "http://schemas.openxmlformats.org/drawingml/2006/chart", A = "http://schemas.openxmlformats.org/drawingml/2006/main";
  const k = (el: Element | Document, ns: string, n: string) => Array.from(el.getElementsByTagNameNS(ns, n));
  const px = (el: Element | undefined) => {
    if (!el) return [0, 0];
    const col = Number(k(el, XDR, "col")[0]?.textContent ?? 0), row = Number(k(el, XDR, "row")[0]?.textContent ?? 0);
    const co = Number(k(el, XDR, "colOff")[0]?.textContent ?? 0) / 9525, ro = Number(k(el, XDR, "rowOff")[0]?.textContent ?? 0) / 9525;
    let x = co, y = ro; for (let c = 0; c < col; c++) x += colW(sh, c); for (let r = 0; r < row; r++) y += rowH(sh, r);
    return [x, y];
  };
  const out: Chart[] = [];
  for (const anchor of [...k(doc, XDR, "twoCellAnchor"), ...k(doc, XDR, "oneCellAnchor")]) {
    const ref = k(anchor, C, "chart")[0];
    const rid = ref?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const path = rid && target.get(rid);
    const cx = path && (await read(path));
    if (!cx) continue;
    const cd = parseXml(cx);
    const plot = k(cd, C, "plotArea")[0];
    if (!plot) continue;
    const kind = Array.from(plot.children).find((e) => /Chart$/.test(e.localName));
    if (!kind) continue;
    const type: ChartType | null = kind.localName === "barChart" ? (k(kind, C, "barDir")[0]?.getAttribute("val") === "bar" ? "bar" : "column") : kind.localName === "lineChart" ? "line" : kind.localName === "areaChart" ? "area" : /pie|doughnut/i.test(kind.localName) ? "pie" : null;
    if (!type) continue;
    // rango: el rectángulo que cubre todas las referencias de la misma hoja
    let r0 = Infinity, c0 = Infinity, r1 = -1, c1 = -1, horizontal = 0, vertical = 0;
    for (const f of k(kind, C, "f")) {
      const m = /([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/.exec((f.textContent ?? "").replace(/\$/g, ""));
      const q = m && parseRange(`${m[1]}${m[2]}:${m[3] ?? m[1]}${m[4] ?? m[2]}`);
      if (!q) continue;
      r0 = Math.min(r0, q.r0); c0 = Math.min(c0, q.c0); r1 = Math.max(r1, q.r1); c1 = Math.max(c1, q.c1);
      if (f.parentElement?.parentElement?.localName === "val") { if (q.r1 > q.r0) vertical++; else if (q.c1 > q.c0) horizontal++; }
    }
    if (r1 < 0) continue;
    const titleText = k(k(cd, C, "title")[0] ?? cd.createElement("x"), A, "t").map((t) => t.textContent ?? "").join("").trim();
    const [x, y] = px(k(anchor, XDR, "from")[0]);
    const to = k(anchor, XDR, "to")[0];
    const [x2, y2] = to ? px(to) : [x + 480, y + 300];
    const grouping = k(kind, C, "grouping")[0]?.getAttribute("val") ?? "";
    out.push({
      id: newChartId(), type, range: rectAddr({ r0, c0, r1, c1 }), x, y, w: Math.max(200, x2 - x), h: Math.max(140, y2 - y),
      ...(titleText ? { title: titleText } : {}),
      ...(horizontal > vertical ? { byRow: true } : {}),
      ...(/stacked/i.test(grouping) ? { stacked: true } : {}),
      ...(!k(cd, C, "legend").length && type !== "pie" ? { noLegend: true } : {}),
    });
  }
  return out;
}

export async function importXlsx(buf: ArrayBuffer, title: string): Promise<Workbook> {
  const zip = await JSZip.loadAsync(buf);
  const read = async (p: string) => (await zip.file(p)?.async("string")) ?? null;
  const wb = parseXml((await read("xl/workbook.xml")) ?? "");
  const rels = parseXml((await read("xl/_rels/workbook.xml.rels")) ?? "<Relationships/>");
  const target = new Map(Array.from(rels.getElementsByTagName("Relationship")).map((r) => [r.getAttribute("Id"), r.getAttribute("Target") ?? ""]));
  const shared = kids(parseXml((await read("xl/sharedStrings.xml")) ?? `<sst xmlns="${NS}"/>`), "si").map((si) => text(si));

  // Estilos
  const st = parseXml((await read("xl/styles.xml")) ?? `<styleSheet xmlns="${NS}"/>`);
  const codes = new Map(kids(st, "numFmt").map((n) => [Number(n.getAttribute("numFmtId")), n.getAttribute("formatCode") ?? ""]));
  const fonts = kids(st, "fonts")[0] ? kids(kids(st, "fonts")[0], "font") : [];
  const fills = kids(st, "fills")[0] ? kids(kids(st, "fills")[0], "fill") : [];
  const borders = kids(st, "borders")[0] ? kids(kids(st, "borders")[0], "border") : [];
  const xfs = kids(st, "cellXfs")[0] ? kids(kids(st, "cellXfs")[0], "xf") : [];
  const dxfs = (kids(st, "dxfs")[0] ? kids(kids(st, "dxfs")[0], "dxf") : []).map((d): CondStyle => {
    const out: CondStyle = {};
    const font = kids(d, "font")[0];
    if (font && kids(font, "b").length) out.b = true;
    const fc = font && hex(kids(font, "color")[0]);
    if (fc) out.color = fc;
    const pf = kids(d, "patternFill")[0];
    const bg = pf && (hex(kids(pf, "bgColor")[0]) ?? hex(kids(pf, "fgColor")[0]));
    if (bg) out.bg = bg;
    return out;
  });
  const pendingFilters: { sheet: number; col: number; visible: Set<string>; blank: boolean }[] = [];
  const styleOf = xfs.map((xf): CellStyle | undefined => {
    const out: CellStyle = {};
    const numId = Number(xf.getAttribute("numFmtId") ?? 0);
    Object.assign(out, fmtFromCode(numId, codes.get(numId)));
    const font = fonts[Number(xf.getAttribute("fontId") ?? 0)];
    if (font) {
      if (kids(font, "b").length) out.b = true;
      if (kids(font, "i").length) out.i = true;
      if (kids(font, "u").length) out.u = true;
      if (kids(font, "strike").length) out.s = true;
      const c = hex(kids(font, "color")[0]);
      if (c && c.toUpperCase() !== "#000000") out.color = c;
      const sz = Number(kids(font, "sz")[0]?.getAttribute("val") ?? 11);
      if (sz && sz !== 11 && sz !== 10) out.fs = sz;
      const name = (kids(font, "name")[0]?.getAttribute("val") ?? "").toLowerCase();
      if (/consolas|courier|mono|menlo/.test(name)) out.ff = "mono";
      else if (/cambria|times|georgia|garamond|serif|book antiqua/.test(name) && !/sans/.test(name)) out.ff = "serif";
    }
    const fill = fills[Number(xf.getAttribute("fillId") ?? 0)];
    const pf = fill && kids(fill, "patternFill")[0];
    if (pf?.getAttribute("patternType") === "solid") { const c = hex(kids(pf, "fgColor")[0]); if (c) out.bg = c; }
    const border = borders[Number(xf.getAttribute("borderId") ?? 0)];
    if (border) {
      const side = (tag: string): BorderLine | undefined => {
        const el = kids(border, tag)[0];
        const style = el?.getAttribute("style");
        if (!style || style === "none") return undefined;
        const kind = /thick/.test(style) ? "thick" : /medium/.test(style) ? (/dash/i.test(style) ? "dashed" : "medium") : style === "double" ? "double" : /dot/i.test(style) ? "dotted" : /dash/i.test(style) ? "dashed" : "thin";
        const c = hex(kids(el, "color")[0]);
        return c && c.toUpperCase() !== "#000000" ? `${kind} ${c}` : kind;
      };
      const bd = { t: side("top"), r: side("right"), b: side("bottom"), l: side("left") };
      if (bd.t || bd.r || bd.b || bd.l) out.bd = Object.fromEntries(Object.entries(bd).filter(([, v]) => v)) as CellStyle["bd"];
    }
    const al = kids(xf, "alignment")[0];
    const h = al?.getAttribute("horizontal");
    if (h === "left" || h === "center" || h === "right") out.align = h;
    if (al?.getAttribute("wrapText") === "1") out.wrap = true;
    const v = al?.getAttribute("vertical");
    if (v === "top" && !out.wrap) out.va = "top";
    else if (v === "center") out.va = "middle";
    return Object.keys(out).length ? out : undefined;
  });

  const sheets: Sheet[] = [];
  for (const el of kids(wb, "sheet")) {
    const rid = el.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") ?? el.getAttribute("r:id");
    let path = target.get(rid) ?? "";
    path = path.startsWith("/") ? path.slice(1) : `xl/${path}`;
    const xml = await read(path);
    if (!xml) continue;
    const doc = parseXml(xml);
    const sh = blankSheet(el.getAttribute("name") ?? `Hoja${sheets.length + 1}`);
    let maxR = 0, maxC = 0;
    for (const c of kids(doc, "c")) {
      const pos = parseAddr(c.getAttribute("r") ?? "");
      if (!pos) continue;
      const [r, col] = pos;
      const t = c.getAttribute("t");
      const f = kids(c, "f")[0]?.textContent;
      const v = kids(c, "v")[0]?.textContent ?? "";
      let raw = "";
      if (f) raw = fromExcelFormula(f);
      else if (t === "s") raw = shared[Number(v)] ?? "";
      else if (t === "inlineStr") raw = text(kids(c, "is")[0]);
      else if (t === "b") raw = v === "1" ? "TRUE" : "FALSE";
      else if (t === "str" || t === "e") raw = v;
      else raw = v;
      // Un texto que parece número o fórmula se guarda como texto
      if (!f && (t === "s" || t === "inlineStr" || t === "str") && (raw.startsWith("=") || /^[-+]?\d/.test(raw))) raw = `'${raw}`;
      const style = styleOf[Number(c.getAttribute("s") ?? 0)];
      if (!raw && !style) continue;
      sh.cells[key(r, col)] = style ? { v: raw, st: style } : { v: raw };
      maxR = Math.max(maxR, r); maxC = Math.max(maxC, col);
    }
    // Fórmulas compartidas: Excel guarda solo la primera; el resto se reconstruye
    for (const c of kids(doc, "c")) {
      const f = kids(c, "f")[0];
      if (f?.getAttribute("t") !== "shared" || f.textContent) continue;
      const si = f.getAttribute("si");
      const master = kids(doc, "f").find((x) => x.getAttribute("t") === "shared" && x.getAttribute("si") === si && x.textContent);
      const mPos = master && parseAddr((master.parentElement as Element).getAttribute("r") ?? "");
      const pos = parseAddr(c.getAttribute("r") ?? "");
      if (!master || !mPos || !pos) continue;
      const k = key(pos[0], pos[1]);
      sh.cells[k] = { ...sh.cells[k], v: translate(fromExcelFormula(master.textContent ?? ""), pos[0] - mPos[0], pos[1] - mPos[1]) };
    }
    const hideC: number[] = [], hideR: number[] = [];
    for (const col of kids(doc, "col")) {
      const min = Number(col.getAttribute("min")), max = Number(col.getAttribute("max")), w = Number(col.getAttribute("width"));
      if (max - min > 200) continue;
      for (let i = min; i <= max; i++) { if (w && col.getAttribute("customWidth") !== "0") sh.colW[i - 1] = Math.round(w * 7); if (col.getAttribute("hidden") === "1") hideC.push(i - 1); }
    }
    for (const row of kids(doc, "row")) {
      const ht = Number(row.getAttribute("ht"));
      if (row.getAttribute("customHeight") === "1" && ht) sh.rowH[Number(row.getAttribute("r")) - 1] = Math.round(ht / 0.75);
      if (row.getAttribute("hidden") === "1") hideR.push(Number(row.getAttribute("r")) - 1);
    }
    if (hideC.length) sh.hideC = hideC;
    const tab = hex(kids(doc, "tabColor")[0]);
    if (tab) sh.tab = tab;
    // Configuración de página
    const ps: PrintSetup = {};
    const po = kids(doc, "printOptions")[0], pm = kids(doc, "pageMargins")[0], pg = kids(doc, "pageSetup")[0], hfx = kids(doc, "headerFooter")[0];
    if (po?.getAttribute("gridLines") === "1") ps.grid = true;
    if (po?.getAttribute("headings") === "1") ps.headings = true;
    if (po?.getAttribute("horizontalCentered") === "1") ps.center = true;
    if (pg?.getAttribute("orientation") === "landscape") ps.landscape = true;
    if (kids(doc, "pageSetUpPr")[0]?.getAttribute("fitToPage") === "1") ps.fit = pg?.getAttribute("fitToHeight") === "0" ? "width" : "page";
    const ml = Number(pm?.getAttribute("left") ?? 0.7);
    if (pm && ml < 0.4) ps.margins = "narrow"; else if (pm && ml > 0.9) ps.margins = "wide";
    const hfText = (t?: string | null) => (t ? t.replace(/&[LCR]/g, " ").replace(/&P/g, "{página}").replace(/&N/g, "{páginas}").replace(/&"[^"]*"|&\d+|&[A-Z]/g, "").trim() : "");
    const hd = hfText(kids(hfx ?? doc, "oddHeader")[0]?.textContent), ft = hfText(kids(hfx ?? doc, "oddFooter")[0]?.textContent);
    if (hfx && hd) ps.header = hd;
    if (hfx && ft) ps.footer = ft;
    if (Object.keys(ps).length) sh.print = ps;
    // Notas y gráficos (en las relaciones de la hoja)
    const relPath = path.replace(/([^/]+)$/, "_rels/$1.rels");
    const srels = parseXml((await read(relPath)) ?? "<Relationships/>");
    const resolve = (base: string, t: string) => { if (t.startsWith("/")) return t.slice(1); const parts = base.split("/").slice(0, -1); for (const seg of t.split("/")) { if (seg === "..") parts.pop(); else if (seg !== ".") parts.push(seg); } return parts.join("/"); };
    for (const rel of Array.from(srels.getElementsByTagName("Relationship"))) {
      const type = rel.getAttribute("Type") ?? "", t = resolve(path, rel.getAttribute("Target") ?? "");
      if (/\/comments$/.test(type)) {
        const cx = parseXml((await read(t)) ?? "<comments/>");
        for (const cm of kids(cx, "comment")) {
          const pos = parseAddr(cm.getAttribute("ref") ?? "");
          const note = text(kids(cm, "text")[0]).trim();
          if (!pos || !note) continue;
          const k = key(pos[0], pos[1]);
          sh.cells[k] = { ...sh.cells[k], v: sh.cells[k]?.v ?? "", n: note };
        }
      } else if (/\/drawing$/.test(type)) {
        const charts = await importCharts(read, t, resolve, sh);
        if (charts.length) sh.charts = charts;
      }
    }
    const pane = kids(doc, "pane")[0];
    if (pane?.getAttribute("state") === "frozen") { sh.freezeR = Number(pane.getAttribute("ySplit") ?? 0) || undefined; sh.freezeC = Number(pane.getAttribute("xSplit") ?? 0) || undefined; }
    // Celdas combinadas
    const merges = kids(doc, "mergeCell").map((m) => m.getAttribute("ref") ?? "").filter((r) => parseRange(r));
    if (merges.length) sh.merges = merges;
    if (hideR.length) sh.hideR = hideR;
    // Autofiltro (los criterios se traducen al final, cuando ya se pueden calcular los valores)
    const af = kids(doc, "autoFilter")[0];
    const afq = af && parseRange(af.getAttribute("ref") ?? "");
    if (af && afq) {
      sh.filter = { range: rectAddr(afq), hide: {} };
      for (const fc of kids(af, "filterColumn")) {
        const fl = kids(fc, "filters")[0];
        if (!fl) continue;
        pendingFilters.push({ sheet: sheets.length, col: afq.c0 + Number(fc.getAttribute("colId") ?? 0), visible: new Set(kids(fl, "filter").map((x) => x.getAttribute("val") ?? "")), blank: fl.getAttribute("blank") === "1" });
      }
    }
    // Formato condicional
    const cond: CondRule[] = [];
    const rules: { prio: number; rule: CondRule }[] = [];
    for (const cf of kids(doc, "conditionalFormatting")) {
      const sq = (cf.getAttribute("sqref") ?? "").split(/\s+/)[0];
      const q = parseRange(sq);
      if (!q) continue;
      for (const r of kids(cf, "cfRule")) {
        const type = r.getAttribute("type") ?? "";
        const fs = kids(r, "formula").map((f) => f.textContent ?? "");
        const style = r.getAttribute("dxfId") !== null ? dxfs[Number(r.getAttribute("dxfId"))] : undefined;
        const arg = (f?: string) => { if (f === undefined) return undefined; const t = f.trim(); if (/^"(.*)"$/s.test(t)) return t.slice(1, -1).replace(/""/g, '"'); if (/^-?\d+(\.\d+)?$/.test(t)) return editText(t); return fromExcelFormula(`=${t}`); };
        const base = { id: newRuleId(), range: rectAddr(q), style };
        let rule: CondRule | null = null;
        const ops: Record<string, CondType> = { greaterThan: "gt", lessThan: "lt", between: "between", equal: "eq", notEqual: "neq" };
        if (type === "cellIs" && ops[r.getAttribute("operator") ?? ""]) rule = { ...base, type: ops[r.getAttribute("operator")!], a: arg(fs[0]), b: arg(fs[1]) };
        else if (type === "containsText") rule = { ...base, type: "contains", a: r.getAttribute("text") ?? "" };
        else if (type === "notContainsText") rule = { ...base, type: "notContains", a: r.getAttribute("text") ?? "" };
        else if (type === "containsBlanks") rule = { ...base, type: "blank" };
        else if (type === "notContainsBlanks") rule = { ...base, type: "notBlank" };
        else if (type === "duplicateValues") rule = { ...base, type: "dup" };
        else if (type === "uniqueValues") rule = { ...base, type: "unique" };
        else if (type === "top10") rule = { ...base, type: r.getAttribute("bottom") === "1" ? "bottom" : "top", a: r.getAttribute("rank") ?? "10" };
        else if (type === "aboveAverage") rule = { ...base, type: r.getAttribute("aboveAverage") === "0" ? "below" : "above" };
        else if (type === "colorScale") { const cs = kids(r, "color").map((c) => hex(c)).filter((c): c is string => !!c); if (cs.length >= 2) rule = { id: base.id, range: base.range, type: "scale", colors: cs }; }
        else if (type === "dataBar") rule = { id: base.id, range: base.range, type: "bar", colors: [hex(kids(r, "color")[0]) ?? "#2F6BC4"] };
        if (rule) rules.push({ prio: Number(r.getAttribute("priority") ?? 99), rule });
      }
    }
    rules.sort((a, b) => a.prio - b.prio).forEach((x) => cond.push(x.rule));
    if (cond.length) sh.cond = cond;
    // Validación de datos
    const valid: Validation[] = [];
    const types: Record<string, ValidType> = { list: "list", decimal: "number", whole: "integer", date: "date", textLength: "length" };
    for (const dv of kids(doc, "dataValidation")) {
      const type = types[dv.getAttribute("type") ?? ""];
      const q = parseRange((dv.getAttribute("sqref") ?? "").split(/\s+/)[0]);
      if (!type || !q) continue;
      const f1 = kids(dv, "formula1")[0]?.textContent ?? "", f2 = kids(dv, "formula2")[0]?.textContent ?? "";
      const lit = (f: string) => (/^-?\d+(\.\d+)?$/.test(f.trim()) ? editText(f.trim()) : f ? fromExcelFormula(`=${f}`) : undefined);
      const v: Validation = { id: newRuleId(), range: rectAddr(q), type, strict: (dv.getAttribute("errorStyle") ?? "stop") === "stop", ...(dv.getAttribute("error") ? { msg: dv.getAttribute("error")! } : {}) };
      if (type === "list") v.list = /^".*"$/s.test(f1.trim()) ? f1.trim().slice(1, -1).replace(/""/g, '"').split(",").map((x) => x.trim()).join(", ") : fromExcelFormula(`=${f1}`);
      else {
        const op = dv.getAttribute("operator") ?? "between";
        if (op === "between") { v.min = lit(f1); v.max = lit(f2); }
        else if (op === "greaterThanOrEqual" || op === "greaterThan") v.min = lit(f1);
        else if (op === "lessThanOrEqual" || op === "lessThan") v.max = lit(f1);
        else { v.min = lit(f1); v.max = lit(f1); }
      }
      valid.push(v);
    }
    if (valid.length) sh.valid = valid;
    sh.rows = Math.max(200, maxR + 50);
    sh.cols = Math.max(26, maxC + 5);
    sheets.push(sh);
  }
  if (!sheets.length) throw new Error("El archivo no contiene hojas.");
  const now = new Date().toISOString();
  const book: Workbook = { id: "", title, sheets, active: 0, createdAt: now, updatedAt: now };
  const bookNames: Record<string, string> = {};
  for (const dn of kids(wb, "definedName")) {
    const name = dn.getAttribute("name") ?? "", ref = (dn.textContent ?? "").trim();
    const local = dn.getAttribute("localSheetId");
    const sh = local !== null ? sheets[Number(local)] : undefined;
    if (name === "_xlnm.Print_Area" && sh) { const m = /!?\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/.exec(ref.split(",")[0]); if (m) sh.print = { ...sh.print, area: `${m[1]}${m[2]}:${m[3]}${m[4]}` }; }
    else if (name === "_xlnm.Print_Titles" && sh) { const m = /\$(\d+):\$(\d+)/.exec(ref); if (m) sh.print = { ...sh.print, repeat: Number(m[2]) - Number(m[1]) + 1 }; }
    else if (!name.startsWith("_xlnm") && dn.getAttribute("hidden") !== "1" && local === null && ref && !/#REF!/.test(ref)) bookNames[name] = `=${fromExcelFormula(`=${ref}`).replace(/^=+/, "")}`;
  }
  if (Object.keys(bookNames).length) book.names = bookNames;
  if (pendingFilters.length) {
    const calc = new Calc(book);
    for (const pf of pendingFilters) {
      const sh = sheets[pf.sheet];
      const q = filterRange(sh);
      if (!q || !sh.filter) continue;
      const hide = columnValues(sh, pf.sheet, calc, pf.col).map((v) => v.text).filter((t) => (t === "" ? !pf.blank : !pf.visible.has(t)));
      if (hide.length) sh.filter.hide[pf.col - q.c0] = hide;
    }
  }
  return book;
}

/* ───────────── CSV ───────────── */

export function exportCsv(book: Workbook, si: number): string {
  const sh = book.sheets[si];
  const calc = new Calc(book);
  let r1 = -1, c1 = -1;
  for (const k of Object.keys(sh.cells)) { const [r, c] = unkey(k); if (sh.cells[k].v) { r1 = Math.max(r1, r); c1 = Math.max(c1, c); } }
  const lines: string[] = [];
  for (let r = 0; r <= r1; r++) {
    const row: string[] = [];
    for (let c = 0; c <= c1; c++) {
      const v = calc.value(si, r, c);
      let s = v === null ? "" : v instanceof FErr ? v.code : typeof v === "number" ? String(v).replace(".", ",") : String(v);
      if (/[;"\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
      row.push(s);
    }
    lines.push(row.join(";"));
  }
  return `\uFEFF${lines.join("\r\n")}`;
}

/** Lee un CSV o TSV (detecta el separador: «;», «,» o tabulador). */
export function parseDelimited(src: string): string[][] {
  const textIn = src.replace(/^\uFEFF/, "");
  const first = textIn.split(/\r?\n/, 1)[0] ?? "";
  const sep = first.includes("\t") ? "\t" : (first.match(/;/g)?.length ?? 0) >= (first.match(/,/g)?.length ?? 0) && first.includes(";") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < textIn.length; i++) {
    const ch = textIn[i];
    if (q) {
      if (ch === '"' && textIn[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") q = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && textIn[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export function sheetFromRows(name: string, rows: string[][]): Sheet {
  const sh = blankSheet(name, Math.max(200, rows.length + 50), Math.max(26, ...rows.map((r) => r.length + 4)));
  rows.forEach((row, r) => row.forEach((v, c) => {
    if (v === "") return;
    const p = parseInput(v);
    sh.cells[key(r, c)] = p.fmt ? { v: p.v, st: { fmt: p.fmt } } : { v: p.v };
  }));
  return sh;
}
