/**
 * Presentación de valores y lectura de lo que escribe el usuario, con el formato español:
 * coma decimal, punto de miles, «12,5 %», «1.234,50 €» y fechas dd/mm/aaaa.
 */
import { FErr, fromSerial, numText, toSerial, type Scalar } from "./formula";
import type { CellStyle, NumFmt } from "./model";
import { locale } from "@/suite/i18n";
import { formatCode, NAMED_CODES } from "./numfmt";

const loc = () => (locale().startsWith("en") ? "en-GB" : "es-ES");
/** Agrupa también los miles de cuatro cifras (1.200), como Excel; Intl no lo hace en español. */
const ALWAYS = "always" as unknown as boolean;

/** Código de formato que aplica a un estilo, si no es uno de los formatos rápidos. */
export function styleCode(st?: CellStyle): string | null {
  const f = st?.fmt;
  if (f === "custom") return st?.code || null;
  if (f === "time" || f === "datetime" || f === "scientific" || f === "fraction" || f === "accounting") {
    const c: string = NAMED_CODES[f];
    if (st?.dec !== undefined && (f === "scientific" || f === "accounting")) return c.replace(/\.00/g, st.dec ? `.${"0".repeat(st.dec)}` : "");
    return c;
  }
  return null;
}

/** Color que impone el código de formato («[Rojo]»), si lo hay. */
export function displayColor(v: Scalar, st?: CellStyle): string | undefined {
  const code = styleCode(st);
  if (!code || v === null || v instanceof FErr || typeof v === "boolean") return undefined;
  return formatCode(v, code, loc() === "es-ES").color;
}

export function display(v: Scalar, st?: CellStyle): string {
  if (v === null) return "";
  const code = styleCode(st);
  if (code && (typeof v === "number" || typeof v === "string")) return formatCode(v, code, loc() === "es-ES").text;
  if (v instanceof FErr) return v.code;
  if (typeof v === "boolean") return v ? (loc() === "es-ES" ? "VERDADERO" : "TRUE") : (loc() === "es-ES" ? "FALSO" : "FALSE");
  if (typeof v === "string") return v;
  const fmt: NumFmt = st?.fmt ?? "general";
  const dec = st?.dec;
  switch (fmt) {
    case "number": return v.toLocaleString(loc(), { minimumFractionDigits: dec ?? 2, maximumFractionDigits: dec ?? 2, useGrouping: ALWAYS });
    case "currency": return v.toLocaleString(loc(), { style: "currency", currency: "EUR", minimumFractionDigits: dec ?? 2, maximumFractionDigits: dec ?? 2, useGrouping: ALWAYS });
    case "percent": return (v * 100).toLocaleString(loc(), { minimumFractionDigits: dec ?? 0, maximumFractionDigits: dec ?? 0 }) + " %";
    case "date": {
      const d = fromSerial(v);
      if (Number.isNaN(d.getTime())) return "#####";
      return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
    }
    case "text": return numText(v);
    default: {
      if (dec !== undefined) return v.toLocaleString(loc(), { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: ALWAYS });
      const a = Math.abs(v);
      if (a !== 0 && (a >= 1e11 || a < 1e-9)) return v.toExponential(4).replace(".", loc() === "es-ES" ? "," : ".");
      return v.toLocaleString(loc(), { maximumFractionDigits: 10, useGrouping: a >= 10000 ? ALWAYS : false });
    }
  }
}

/** Texto que se muestra al editar una celda (los números con el separador decimal local). */
export function editText(raw: string, st?: CellStyle): string {
  if (raw.startsWith("=")) return raw;
  const n = /^[-+]?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(raw) ? Number(raw) : null;
  if (n === null) return raw;
  if (st?.fmt === "date" || st?.fmt === "datetime") return display(n, st);
  if (st?.fmt === "time") return display(n, { fmt: "custom", code: n >= 1 ? "dd/mm/yyyy h:mm:ss" : "h:mm:ss" });
  if (st?.fmt === "percent") return `${numText(n * 100).replace(".", loc() === "es-ES" ? "," : ".")} %`;
  return loc() === "es-ES" ? raw.replace(".", ",") : raw;
}

/**
 * Convierte lo escrito en el valor que se guarda y, si procede, el formato que implica:
 * «1.234,5» → 1234.5 · «15 %» → 0.15 (porcentaje) · «20 €» → 20 (moneda) · «3/4/2026» → fecha.
 */
export function parseInput(text: string, current?: CellStyle): { v: string; fmt?: NumFmt } {
  const t = text.trim();
  if (t === "" ) return { v: "" };
  if (t.startsWith("=") || t.startsWith("'")) return { v: t.startsWith("=") ? t : text };
  if (current?.fmt === "text") return { v: text };
  const es = loc() === "es-ES";
  const date = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(t);
  if (date) {
    const [, a, b] = date.map(Number); let y = Number(date[3]);
    if (y < 100) y += 2000;
    if (b >= 1 && b <= 12 && a >= 1 && a <= 31) return { v: String(toSerial(y, b, a)), fmt: "date" };
  }
  // horas: «14:30», «14:30:15», «2:30 PM» y fecha con hora «3/4/2026 9:15»
  const time = /^(?:(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\s+)?(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm|a\.\s?m\.|p\.\s?m\.)?$/i.exec(t);
  if (time) {
    let h = Number(time[4]);
    const mi = Number(time[5]), se = Number(time[6] ?? 0), ap = time[7]?.toLowerCase().replace(/[.\s]/g, "");
    if (ap === "pm" && h < 12) h += 12;
    if (ap === "am" && h === 12) h = 0;
    if (mi < 60 && se < 60 && h < 48) {
      let day = 0;
      if (time[1]) { let y = Number(time[3]); if (y < 100) y += 2000; day = toSerial(y, Number(time[2]), Number(time[1])); }
      const frac = (h * 3600 + mi * 60 + se) / 86400;
      return { v: numText(Number((day + frac).toFixed(10))), fmt: time[1] ? "datetime" : "time" };
    }
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (iso) return { v: String(toSerial(Number(iso[1]), Number(iso[2]), Number(iso[3]))), fmt: "date" };
  let s = t.replace(/\s/g, "");
  let fmt: NumFmt | undefined;
  if (s.endsWith("%")) { fmt = "percent"; s = s.slice(0, -1); }
  if (s.endsWith("€") || s.startsWith("€")) { fmt = "currency"; s = s.replace("€", ""); }
  const dec = es ? "," : ".";
  const grp = es ? "." : ",";
  // 1.234,5 · 1234,5 · 1234.5 (también se acepta el punto decimal en español si no hay agrupación)
  let norm: string | null = null;
  if (new RegExp(`^[-+]?\\d{1,3}(\\${grp}\\d{3})+(\\${dec}\\d+)?$`).test(s)) norm = s.split(grp).join("").replace(dec, ".");
  else if (new RegExp(`^[-+]?\\d*\\${dec}?\\d+$`).test(s)) norm = s.replace(dec, ".");
  else if (/^[-+]?\d*\.?\d+([eE][-+]?\d+)?$/.test(s)) norm = s;
  if (norm === null) return { v: text };
  let n = Number(norm);
  if (!Number.isFinite(n)) return { v: text };
  if (fmt === "percent") n /= 100;
  return { v: numText(n), fmt };
}
