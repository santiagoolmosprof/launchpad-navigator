/**
 * Importar y exportar XLSX (Office Open XML) y CSV.
 * - Exporta fórmulas (en inglés, como las guarda Excel) con su último valor, formatos de
 *   número, negrita, cursiva, colores, alineación, anchos de columna y paneles inmovilizados.
 * - Importa valores, fórmulas, textos compartidos, formatos de número básicos, negrita,
 *   cursiva, colores de texto y fondo, alineación y anchos.
 */
import JSZip from "jszip";
import { Calc, FErr, fromExcelFormula, toExcelFormula, translate, type Scalar } from "./formula";
import { blankSheet, colName, key, newRuleId, parseAddr, parseRange, rectAddr, unkey, type CellStyle, type CondRule, type CondStyle, type CondType, type NumFmt, type Sheet, type Validation, type ValidType, type Workbook } from "./model";
import { columnValues, filterRange, hiddenRows } from "./features";
import { editText, parseInput } from "./format";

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
    const font = `<font>${st.b ? "<b/>" : ""}${st.i ? "<i/>" : ""}${st.u ? "<u/>" : ""}${st.s ? "<strike/>" : ""}<sz val="11"/>${st.color ? `<color rgb="${argb(st.color)}"/>` : ""}<name val="Calibri"/></font>`;
    const fontId = this.idx(this.fonts, font);
    const fillId = st.bg ? this.idx(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="${argb(st.bg)}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const borderId = st.border ? 1 : 0;
    const f = FMT_CODE[st.fmt ?? "general"](st.dec);
    let numId = f.id;
    if (f.code) { let i = this.numFmts.indexOf(f.code); if (i < 0) i = this.numFmts.push(f.code) - 1; numId = 164 + i; }
    const align = st.align || st.wrap ? `<alignment${st.align ? ` horizontal="${st.align}"` : ""}${st.wrap ? ' wrapText="1" vertical="top"' : ""}/>` : "";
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

function sheetXml(sh: Sheet, si: number, calc: Calc, styles: Styles) {
  const byRow = new Map<number, number[]>();
  for (const k of Object.keys(sh.cells)) { const [r, c] = unkey(k); if (!byRow.has(r)) byRow.set(r, []); byRow.get(r)!.push(c); }
  const hidden = hiddenRows(sh, si, calc);
  for (const r of hidden) if (!byRow.has(r)) byRow.set(r, []);
  const rows = [...byRow.keys()].sort((a, b) => a - b).map((r) => {
    const cs = byRow.get(r)!.sort((a, b) => a - b);
    const h = (sh.rowH[r] ? ` ht="${(sh.rowH[r] * 0.75).toFixed(2)}" customHeight="1"` : "") + (hidden.has(r) ? ' hidden="1"' : "");
    return `<row r="${r + 1}"${h}>${cs.map((c) => { const cell = sh.cells[key(r, c)]; return cellXml(`${colName(c)}${r + 1}`, cell.v, calc.value(si, r, c), styles.of(cell.st)); }).join("")}</row>`;
  }).join("");
  const cols = Object.entries(sh.colW).sort((a, b) => Number(a[0]) - Number(b[0])).map(([c, w]) => `<col min="${Number(c) + 1}" max="${Number(c) + 1}" width="${(w / 7).toFixed(2)}" customWidth="1"/>`).join("");
  const fr = sh.freezeR ?? 0, fc = sh.freezeC ?? 0;
  const pane = fr || fc ? `<pane${fc ? ` xSplit="${fc}"` : ""}${fr ? ` ySplit="${fr}"` : ""} topLeftCell="${colName(fc)}${fr + 1}" activePane="${fr && fc ? "bottomRight" : fr ? "bottomLeft" : "topRight"}" state="frozen"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${si === 0 ? ' tabSelected="1"' : ""}>${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/>${cols ? `<cols>${cols}</cols>` : ""}<sheetData>${rows}</sheetData>${extrasXml(sh, si, calc, styles)}</worksheet>`;
}

/** Valor de una regla o validación tal como lo espera una fórmula de Excel. */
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
function filterNames(book: Workbook, names: string[]) {
  const defs = book.sheets.flatMap((s, i) => {
    const q = filterRange(s);
    if (!q || !s.filter) return [];
    const abs = `$${colName(q.c0)}$${q.r0 + 1}:$${colName(q.c1)}$${q.r1 + 1}`;
    return [`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${names[i].replace(/'/g, "''")}'!${abs}</definedName>`];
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
  const sheets = book.sheets.map((s, i) => sheetXml(s, i, calc, styles));
  const names = book.sheets.map((s) => esc(s.name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31) || "Hoja"));
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${filterNames(book, names)}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`);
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

function fmtFromCode(id: number, code?: string): { fmt?: NumFmt; dec?: number } {
  if (id === 9) return { fmt: "percent", dec: 0 };
  if (id === 10) return { fmt: "percent", dec: 2 };
  if (id === 4 || id === 3) return { fmt: "number", dec: id === 4 ? 2 : 0 };
  if (id === 2) return { dec: 2 };
  if (id === 49) return { fmt: "text" };
  if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47)) return { fmt: "date" };
  if (!code) return {};
  const clean = code.replace(/"[^"]*"/g, (m) => (m.includes("€") ? "€" : "")).replace(/\[[^\]]*\]/g, (m) => (m.includes("€") ? "€" : ""));
  const dec = (clean.split(";")[0].split(".")[1] ?? "").replace(/[^0#]/g, "").length;
  if (/[dmy]/i.test(clean) && !/[0#]/.test(clean)) return { fmt: "date" };
  if (clean.includes("%")) return { fmt: "percent", dec };
  if (/€|\$|£/.test(clean)) return { fmt: "currency", dec };
  if (/[#0],[#0]/.test(clean)) return { fmt: "number", dec };
  if (/0/.test(clean)) return { dec };
  return {};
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
    }
    const fill = fills[Number(xf.getAttribute("fillId") ?? 0)];
    const pf = fill && kids(fill, "patternFill")[0];
    if (pf?.getAttribute("patternType") === "solid") { const c = hex(kids(pf, "fgColor")[0]); if (c) out.bg = c; }
    const border = borders[Number(xf.getAttribute("borderId") ?? 0)];
    if (border && kids(border, "bottom")[0]?.getAttribute("style")) out.border = true;
    const al = kids(xf, "alignment")[0];
    const h = al?.getAttribute("horizontal");
    if (h === "left" || h === "center" || h === "right") out.align = h;
    if (al?.getAttribute("wrapText") === "1") out.wrap = true;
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
    for (const col of kids(doc, "col")) {
      const min = Number(col.getAttribute("min")), max = Number(col.getAttribute("max")), w = Number(col.getAttribute("width"));
      if (!w || max - min > 200) continue;
      for (let i = min; i <= max; i++) sh.colW[i - 1] = Math.round(w * 7);
    }
    for (const row of kids(doc, "row")) {
      const ht = Number(row.getAttribute("ht"));
      if (row.getAttribute("customHeight") === "1" && ht) sh.rowH[Number(row.getAttribute("r")) - 1] = Math.round(ht / 0.75);
    }
    const pane = kids(doc, "pane")[0];
    if (pane?.getAttribute("state") === "frozen") { sh.freezeR = Number(pane.getAttribute("ySplit") ?? 0) || undefined; sh.freezeC = Number(pane.getAttribute("xSplit") ?? 0) || undefined; }
    // Celdas combinadas
    const merges = kids(doc, "mergeCell").map((m) => m.getAttribute("ref") ?? "").filter((r) => parseRange(r));
    if (merges.length) sh.merges = merges;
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
