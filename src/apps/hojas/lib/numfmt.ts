/**
 * Códigos de formato de número con la sintaxis de Excel («#,##0.00 "€";[Red]-#,##0.00»).
 * Los códigos se guardan como en los archivos XLSX (punto decimal y coma de miles); al mostrar
 * el resultado se usan los separadores del idioma.
 *
 * Admite: secciones (positivo;negativo;cero;texto), condiciones ([>100]), colores ([Rojo]),
 * 0 # ?, decimales, miles, escalado por mil («0,»), %, notación científica (E+00),
 * fracciones (# ?/?), texto literal ("…", \x), espacios (_x), relleno (*x, se ignora), @,
 * y fechas y horas (d, dd, ddd, dddd, m…mmmm, yy, yyyy, h, hh, mm, ss, AM/PM, [h]).
 */
/* Sin importar formula.ts (que usa este módulo para TEXTO): mismo origen de fechas que Excel. */
const EPOCH = Date.UTC(1899, 11, 30);
const fromSerial = (n: number) => new Date(EPOCH + Math.round(n * 86400000));

export interface Formatted { text: string; color?: string }

const COLORS: Record<string, string> = {
  black: "#1E1E1C", negro: "#1E1E1C", white: "#FFFFFF", blanco: "#FFFFFF", red: "#C6413A", rojo: "#C6413A",
  green: "#2E8A2A", verde: "#2E8A2A", blue: "#2F6BC4", azul: "#2F6BC4", yellow: "#B88A00", amarillo: "#B88A00",
  magenta: "#B0368C", cyan: "#16858F", cian: "#16858F",
};
const DAYS_ES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Divide en secciones por «;» fuera de comillas y corchetes. */
function sections(code: string): string[] {
  const out: string[] = [];
  let cur = "", q = false, b = false;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (ch === "\\" && !q) { cur += ch + (code[i + 1] ?? ""); i++; continue; }
    if (ch === '"') q = !q;
    else if (!q && ch === "[") b = true;
    else if (!q && ch === "]") b = false;
    if (ch === ";" && !q && !b) { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

type Tok = { t: "lit"; v: string } | { t: "code"; v: string };
/** Separa literales («"€"», «\-», «_)», «*-») del resto del código. */
function tokens(sec: string): Tok[] {
  const out: Tok[] = [];
  const lit = (v: string) => { const last = out[out.length - 1]; if (last?.t === "lit") last.v += v; else out.push({ t: "lit", v }); };
  const code = (v: string) => { const last = out[out.length - 1]; if (last?.t === "code") last.v += v; else out.push({ t: "code", v }); };
  for (let i = 0; i < sec.length; i++) {
    const ch = sec[i];
    const ap = /^(AM\/PM|A\/P)/i.exec(sec.slice(i));
    if (ap) { code(ap[1]); i += ap[1].length - 1; continue; }
    if (ch === '"') { const j = sec.indexOf('"', i + 1); lit(sec.slice(i + 1, j < 0 ? undefined : j)); i = j < 0 ? sec.length : j; }
    else if (ch === "\\") { lit(sec[i + 1] ?? ""); i++; }
    else if (ch === "_") { lit(" "); i++; }
    else if (ch === "*") { i++; }
    else if (ch === "[") { const j = sec.indexOf("]", i); const inner = sec.slice(i + 1, j); if (/^h+$|^m+$|^s+$/i.test(inner)) code(`[${inner}]`); i = j < 0 ? sec.length : j; }
    else if ((ch === "+" || ch === "-") && /[Ee]/.test(sec[i - 1] ?? "") && /[0#?]/.test(sec[i + 1] ?? "")) code(ch);
    else if (/[$\-+/():!^&'~{}<>=´ ]/.test(ch) && !(ch === "/" && /[#?0-9]/.test(sec[i - 1] ?? "") && /[#?0-9]/.test(sec[i + 1] ?? ""))) lit(ch);
    else code(ch);
  }
  return out;
}

const isDate = (sec: string) => /[dyhs]|AM\/PM|A\/P/i.test(sec.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, (m) => (/^\[(h+|m+|s+)\]$/i.test(m) ? "h" : ""))) || (/m/i.test(sec.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, "")) && !/[0#?]/.test(sec.replace(/"[^"]*"|\\./g, "")));

function cond(sec: string): ((n: number) => boolean) | null {
  const m = /\[(<=|>=|<>|<|>|=)(-?[\d.]+)\]/.exec(sec);
  if (!m) return null;
  const v = Number(m[2]);
  return (n) => (m[1] === "<" ? n < v : m[1] === ">" ? n > v : m[1] === "<=" ? n <= v : m[1] === ">=" ? n >= v : m[1] === "=" ? n === v : n !== v);
}

function color(sec: string): string | undefined {
  const m = /\[([A-Za-zÁÉÍÓÚáéíóú]+)\]/.exec(sec);
  return m ? COLORS[m[1].toLowerCase()] : undefined;
}

/** Agrupa los miles de la parte entera. */
const group = (s: string, sep: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, sep);

function fmtNumber(n: number, sec: string, es: boolean): string {
  const toks = tokens(sec);
  const all = toks.filter((t) => t.t === "code").map((t) => t.v).join("");
  const dec = es ? "," : ".", grp = es ? "." : ",";
  let x = Math.abs(n);
  const pct = (all.match(/%/g) ?? []).length;
  x *= 100 ** pct;
  // escalado: comas justo después de la última cifra («#,##0,» divide entre mil)
  let numPart = all.replace(/%/g, "");
  const scale = /[#0?](,+)(?=[^#0?]*$|\.)/.exec(numPart);
  if (scale) { x /= 1000 ** scale[1].length; numPart = numPart.slice(0, scale.index + 1) + numPart.slice(scale.index + 1 + scale[1].length); }

  // científica
  const sci = /([#0?.,]+)E([+-])(0+)/i.exec(numPart);
  if (sci) {
    const [ip, fp = ""] = sci[1].replace(/,/g, "").split(".");
    const dp = fp.length;
    let exp = x === 0 ? 0 : Math.floor(Math.log10(x));
    const iDigits = Math.max(1, ip.replace(/[^0#?]/g, "").length);
    if (iDigits > 1) exp = Math.floor(exp / iDigits) * iDigits;
    let mant = x / 10 ** exp;
    if (Number(mant.toFixed(dp)) >= 10 ** iDigits) { mant /= 10; exp += 1; }
    const m = mant.toFixed(dp).replace(".", dec);
    const e = `E${exp < 0 ? "-" : sci[2] === "+" ? "+" : ""}${String(Math.abs(exp)).padStart(sci[3].length, "0")}`;
    return render(toks, m + e);
  }

  // fracción
  const fr = /([#0?]*)\s*([#0?]+)\/([#0?]+|\d+)/.exec(numPart);
  if (fr) {
    const whole = fr[1] ? Math.floor(x) : 0;
    const f = x - whole;
    const fixed = /^\d+$/.test(fr[3]) ? Number(fr[3]) : 0;
    const maxDen = fixed || 10 ** fr[3].length - 1;
    let bn = 0, bd = 1, err = Infinity;
    if (fixed) { bd = fixed; bn = Math.round(f * fixed); }
    else for (let d = 1; d <= maxDen; d++) { const nn = Math.round(f * d); const e2 = Math.abs(f - nn / d); if (e2 < err - 1e-12) { err = e2; bn = nn; bd = d; } }
    let w = whole;
    if (bn === bd) { w += 1; bn = 0; }
    const pad = (v: number, mask: string) => String(v).padStart(mask.replace(/[^0?]/g, "").length, " ");
    const fracTxt = bn ? `${pad(bn, fr[2])}/${String(bd).padEnd(fr[3].length, " ")}` : fr[1] ? " ".repeat(fr[2].length + fr[3].length + 1) : `0/${bd}`;
    const txt = fr[1] ? `${w || bn ? (w ? String(w) : "") : "0"}${w && bn ? " " : ""}${bn || !w ? fracTxt : ""}`.trimEnd() || "0" : fracTxt;
    return render(toks, txt);
  }

  const [ipMask, fpMask = ""] = numPart.split(".");
  const fpDigits = fpMask.replace(/[^0#?]/g, "");
  const minInt = (ipMask.match(/0/g) ?? []).length;
  const useGroup = /[#0?],[#0?]/.test(ipMask);
  let fixed = x.toFixed(fpDigits.length);
  let [ip, fp = ""] = fixed.split(".");
  // los # del final de la parte decimal no muestran ceros
  if (fp) { let k = fp.length; while (k > 0 && fpDigits[k - 1] !== "0" && fp[k - 1] === "0") k--; fp = fp.slice(0, k); }
  if (ip === "0" && minInt === 0) ip = "";
  ip = ip.padStart(minInt, "0");
  if (useGroup) ip = group(ip, grp);
  fixed = ip + (fpDigits.length && (fp || fpMask.includes("0")) ? dec + fp : fpMask && !fpDigits.length ? dec : "");
  if (!fixed) fixed = fpDigits.length ? `0${dec}` : "";
  return render(toks, fixed);
}

/** Recompone los literales alrededor del número formateado. */
function render(toks: Tok[], num: string): string {
  const first = toks.findIndex((t) => t.t === "code");
  let last = -1;
  toks.forEach((t, i) => { if (t.t === "code") last = i; });
  if (first < 0) return toks.map((t) => t.v).join("") + num;
  let out = "";
  toks.forEach((t, i) => {
    if (i === first) out += num;
    // los literales dentro del patrón del número (entre dos trozos de código) ya están en `num`
    if (t.t === "lit" && (i < first || i > last)) out += t.v;
    if (t.t === "code" && t.v.includes("%")) out += "%";
  });
  return out;
}

function fmtDate(n: number, sec: string, es: boolean): string {
  const d = fromSerial(n);
  if (Number.isNaN(d.getTime())) return "#####";
  const ampm = /AM\/PM|A\/P/i.test(sec);
  const toks = tokens(sec);
  const H = d.getUTCHours(), M = d.getUTCMinutes();
  const S = d.getUTCSeconds() + (d.getUTCMilliseconds() >= 500 ? 1 : 0);
  let out = "";
  let prevHour = false;
  for (let ti = 0; ti < toks.length; ti++) {
    const t = toks[ti];
    if (t.t === "lit") { out += t.v; continue; }
    const s = t.v;
    const later = toks.slice(ti + 1).map((x) => (x.t === "code" ? x.v : "")).join("");
    let i = 0;
    while (i < s.length) {
      const rest = s.slice(i);
      let m: RegExpExecArray | null;
      if ((m = /^\[(h+|m+|s+)\]/i.exec(rest))) {
        const u = m[1][0].toLowerCase(), total = n * (u === "h" ? 24 : u === "m" ? 1440 : 86400);
        out += String(Math.floor(total + 1e-9)).padStart(m[1].length, "0"); i += m[0].length; prevHour = u === "h"; continue;
      }
      if ((m = /^(AM\/PM|A\/P)/i.exec(rest))) { out += H < 12 ? (m[1].length > 3 ? "AM" : "A") : m[1].length > 3 ? "PM" : "P"; i += m[0].length; continue; }
      if ((m = /^(y+|a{2,})/i.exec(rest))) { const y = d.getUTCFullYear(); out += m[1].length <= 2 ? String(y % 100).padStart(2, "0") : String(y); i += m[1].length; continue; }
      if ((m = /^d+/i.exec(rest))) {
        const L = m[0].length, wd = d.getUTCDay();
        out += L === 1 ? String(d.getUTCDate()) : L === 2 ? String(d.getUTCDate()).padStart(2, "0") : L === 3 ? (es ? DAYS_ES : DAYS_EN)[wd].slice(0, 3) : (es ? DAYS_ES : DAYS_EN)[wd];
        i += L; continue;
      }
      if ((m = /^h+/i.exec(rest))) { const h = ampm ? (H % 12 || 12) : H; out += m[0].length > 1 ? String(h).padStart(2, "0") : String(h); i += m[0].length; prevHour = true; continue; }
      if ((m = /^s+/i.exec(rest))) { out += m[0].length > 1 ? String(S % 60).padStart(2, "0") : String(S % 60); i += m[0].length; continue; }
      if ((m = /^m+/i.exec(rest))) {
        const L = m[0].length;
        // «m» tras una hora o antes de segundos son minutos
        const after = s.slice(i + L) + later;
        const minute = L <= 2 && (prevHour || /^[^dmy]*s/i.test(after));
        if (minute) out += L > 1 ? String(M).padStart(2, "0") : String(M);
        else { const mo = d.getUTCMonth(); out += L === 1 ? String(mo + 1) : L === 2 ? String(mo + 1).padStart(2, "0") : L === 3 ? (es ? MONTHS_ES : MONTHS_EN)[mo].slice(0, 3) : L === 5 ? (es ? MONTHS_ES : MONTHS_EN)[mo][0] : (es ? MONTHS_ES : MONTHS_EN)[mo]; }
        i += L; prevHour = false; continue;
      }
      if (rest[0] === "." && /^\.0+/.test(rest)) { const k = /^\.0+/.exec(rest)![0].length - 1; out += (es ? "," : ".") + String(d.getUTCMilliseconds()).padStart(3, "0").slice(0, k); i += k + 1; continue; }
      if (rest[0] === "@") { i++; continue; }
      out += rest[0]; i++;
    }
  }
  return out;
}

/**
 * Aplica un código de formato a un valor. `es` elige los separadores del español.
 * Los textos solo cambian si hay una sección de texto (cuarta, o la única con @).
 */
export function formatCode(v: number | string, code: string, es: boolean): Formatted {
  const secs = sections(code);
  if (typeof v === "string") {
    const ts = secs.length >= 4 ? secs[3] : secs.find((s) => s.includes("@"));
    if (!ts) return { text: v };
    return { text: tokens(ts).map((t) => (t.t === "lit" ? t.v : t.v.replace(/@/g, v))).join(""), color: color(ts) };
  }
  let sec = secs[0], n = v, signed = false;
  const c0 = cond(secs[0] ?? ""), c1 = cond(secs[1] ?? "");
  if (c0 || c1) {
    if (c0 && c0(v)) sec = secs[0];
    else if (c1 && c1(v)) { sec = secs[1]; }
    else sec = secs[c0 && c1 ? 2 : 1] ?? secs[0];
    if (sec !== secs[0] && v < 0) n = Math.abs(v);
    signed = sec === secs[0] && v < 0;
  } else if (v < 0 && secs.length >= 2 && secs[1].trim() !== "") { sec = secs[1]; n = -v; }
  else if (v === 0 && secs.length >= 3) sec = secs[2];
  else signed = v < 0;
  if (sec.trim().toLowerCase() === "general" || sec.trim() === "") return { text: String(v), color: color(sec) };
  const text = isDate(sec) ? fmtDate(n, sec, es) : fmtNumber(n, sec.replace(/\[[^\]]*\]/g, ""), es);
  const neg = signed && !isDate(sec) && /[1-9]/.test(text);
  return { text: neg ? `-${text}` : text, color: color(sec) };
}

/** Código en la forma del idioma (para mostrarlo al usuario): en español se intercambian «.» y «,». */
export function localCode(code: string, es: boolean): string {
  return es ? swapSeparators(code) : code;
}
/** Vuelve a la forma de los archivos (punto decimal, coma de miles). */
export function fileCode(code: string, es: boolean): string {
  return es ? swapSeparators(code) : code;
}
function swapSeparators(code: string): string {
  let out = "", q = false, b = false;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (ch === "\\" && !q) { out += ch + (code[i + 1] ?? ""); i++; continue; }
    if (ch === '"') q = !q;
    else if (!q && ch === "[") b = true;
    else if (!q && ch === "]") b = false;
    out += q || b ? ch : ch === "." ? "," : ch === "," ? "." : ch;
  }
  return out;
}

/** Códigos que equivalen a los formatos con nombre (se usan al exportar). */
export const NAMED_CODES = {
  time: "h:mm",
  datetime: "dd/mm/yyyy h:mm",
  scientific: "0.00E+00",
  fraction: "# ?/?",
  accounting: '_-* #,##0.00 "€"_-;-* #,##0.00 "€"_-;_-* "-"?? "€"_-;_-@_-',
} as const;
