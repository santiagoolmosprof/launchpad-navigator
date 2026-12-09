import { useSyncExternalStore } from "react";
import type { MenuItem } from "./shell/menu";

import { locale, LOCALES, setLocale, tt } from "@/suite/i18n";
/**
 * Tema claro/oscuro común a toda la suite. La preferencia se guarda en localStorage y se
 * aplica en <html data-theme="light|dark"> (y la clase .dark para Tailwind), así que vale
 * para el menú principal, Folio y Guion (Vector siempre es oscuro). Las pestañas abiertas se
 * sincronizan con el evento "storage".
 *
 * "Papel oscuro" invierte también la hoja del documento (data-paper="dark"); por defecto la
 * hoja sigue clara aunque la interfaz sea oscura, como en los procesadores de texto.
 */
export type ThemePref = "light" | "dark" | "system";
const KEY = "atelier:theme";
const PAPER_KEY = "atelier:paper";
const listeners = new Set<() => void>();

const media = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null);

export function themePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "dark" || v === "system" ? v : "light";
  } catch { return "light"; }
}
export const darkPaper = () => { try { return localStorage.getItem(PAPER_KEY) === "dark"; } catch { return false; } };
export const resolvedTheme = (p = themePref()): "light" | "dark" => (p === "system" ? (media()?.matches ? "dark" : "light") : p);

export function applyTheme() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const t = resolvedTheme();
  root.dataset.theme = t;
  root.classList.toggle("dark", t === "dark");
  root.dataset.paper = t === "dark" && darkPaper() ? "dark" : "light";
  listeners.forEach((l) => l());
}

export function setThemePref(p: ThemePref) {
  try { localStorage.setItem(KEY, p); } catch { /* sin almacenamiento */ }
  applyTheme();
}
export function setDarkPaper(on: boolean) {
  try { localStorage.setItem(PAPER_KEY, on ? "dark" : "light"); } catch { /* sin almacenamiento */ }
  applyTheme();
}

let started = false;
/** Se llama una vez al arrancar (main.tsx). */
export function initTheme() {
  applyTheme();
  if (started || typeof window === "undefined") return;
  started = true;
  media()?.addEventListener?.("change", () => applyTheme());
  window.addEventListener("storage", (e) => { if (e.key === KEY || e.key === PAPER_KEY) applyTheme(); });
}

const snapshot = () => `${themePref()}|${resolvedTheme()}|${darkPaper()}`;
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function useTheme() {
  const s = useSyncExternalStore(subscribe, snapshot, () => "light|light|false");
  const [pref, resolved, paper] = s.split("|");
  return { pref: pref as ThemePref, resolved: resolved as "light" | "dark", darkPaper: paper === "true" };
}

/** Submenú "Idioma" (recarga la app en el idioma elegido). */
export function languageMenu(): MenuItem {
  return { sub: tt("Idioma"), items: LOCALES.map((l) => ({ label: l.name, checked: locale() === l.id, run: () => setLocale(l.id) })) };
}

/** Submenú "Tema" para el menú Ver de las apps de documentos. */
export function themeMenu(pref: ThemePref, paper: boolean): MenuItem {
  return { sub: tt("Tema"), items: [
    { label: tt("Claro"), checked: pref === "light", run: () => setThemePref("light") },
    { label: tt("Oscuro"), checked: pref === "dark", run: () => setThemePref("dark") },
    { label: tt("Según el sistema"), checked: pref === "system", run: () => setThemePref("system") },
    "-",
    { label: tt("Papel oscuro"), checked: paper, disabled: resolvedTheme(pref) !== "dark", why: tt("Solo con el tema oscuro"), run: () => setDarkPaper(!paper) },
  ] };
}
