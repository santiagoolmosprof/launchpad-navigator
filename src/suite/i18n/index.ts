/**
 * Idioma de la interfaz. Los textos se escriben en español en el código y se envuelven en
 * `tt("…")`; en inglés se buscan en el diccionario `en.ts` (si falta una entrada, se muestra
 * el original). Los valores variables se pasan aparte: `tt("{0} escenas", n)`.
 *
 * El idioma se fija al arrancar (main.tsx espera a cargar el diccionario antes de pintar),
 * así que cambiarlo recarga la página: no hace falta volver a pintar nada a mano y los
 * textos calculados al cargar un módulo también salen traducidos.
 *
 * Solo se traduce la interfaz. El contenido de los documentos (plantillas, marcas de guion
 * como CONTINÚA, títulos de bibliografía) sigue las convenciones del idioma del documento.
 */
export type Locale = "es" | "en";
export const LOCALES: { id: Locale; name: string }[] = [
  { id: "es", name: "Español" },
  { id: "en", name: "English" },
];
const KEY = "atelier:lang";

let current: Locale = "es";
let dict: Record<string, string> | null = null;

export const locale = () => current;
/** Etiqueta BCP 47 para fechas y números de la interfaz. */
export const localeTag = () => (current === "en" ? "en-GB" : "es-ES");

function storedLocale(): Locale | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "en" || v === "es" ? v : null;
  } catch { return null; }
}

/** Decide el idioma (guardado, o el del navegador la primera vez) y carga su diccionario. */
export async function initLocale(): Promise<Locale> {
  const nav = typeof navigator !== "undefined" ? navigator.language ?? "es" : "es";
  current = storedLocale() ?? (/^es\b/i.test(nav) || /^(ca|gl|eu)\b/i.test(nav) ? "es" : "en");
  if (current === "en") dict = (await import("./en")).EN;
  if (typeof document !== "undefined") document.documentElement.lang = current;
  return current;
}

/** Para pruebas: fija el idioma y el diccionario sin tocar el almacenamiento. */
export function setLocaleForTests(l: Locale, d: Record<string, string> | null) { current = l; dict = d; }

export function setLocale(l: Locale) {
  try { localStorage.setItem(KEY, l); } catch { /* sin almacenamiento */ }
  if (l !== current && typeof location !== "undefined") location.reload();
}

export function tt(s: string, ...args: (string | number | null | undefined)[]): string {
  const out = (dict && dict[s]) || s;
  return args.length ? out.replace(/\{(\d+)\}/g, (m, i) => { const v = args[+i]; return v == null ? "" : String(v); }) : out;
}

/** Igual que tt(), para palabras que cambian de sentido según el sitio: busca "contexto|texto". */
export function ttc(context: string, s: string, ...args: (string | number | null | undefined)[]): string {
  const key = `${context}|${s}`;
  return dict && dict[key] ? tt(key, ...args) : tt(s, ...args);
}
