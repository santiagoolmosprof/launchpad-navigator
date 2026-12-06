import { useSyncExternalStore } from "react";
import { isSub, mod, type MenuDef, type MenuEntry, type MenuItem } from "./menus";
import type { Tool } from "./types";

/**
 * Atajos personalizados. Se guardan en este navegador como { orden → combinación }, donde la
 * orden es «tool:<herramienta>» o «menu:<Menú>/<Submenú>/<Etiqueta>» y la combinación usa
 * «Mod» para Ctrl/⌘ (p. ej. «Mod+Shift+K»). Un atajo propio tiene prioridad sobre los de serie.
 */
const LS = "vector:keys";
export type KeyMap = Record<string, string>;

let map: KeyMap = (() => {
  try { return JSON.parse(localStorage.getItem(LS) ?? "{}") as KeyMap; } catch { return {}; }
})();
const subs = new Set<() => void>();

function save(next: KeyMap) {
  map = next;
  try { localStorage.setItem(LS, JSON.stringify(map)); } catch { /* sin almacenamiento */ }
  subs.forEach((f) => f());
}

export const getKeyMap = () => map;
export const useKeyMap = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, getKeyMap);

/** Asigna una combinación a una orden. Si ya la usaba otra orden propia, se le quita. Devuelve esa orden. */
export function setKey(cmd: string, combo: string | null): string | undefined {
  const next = { ...map };
  let stolen: string | undefined;
  if (combo) for (const [c, k] of Object.entries(next)) if (k === combo && c !== cmd) { delete next[c]; stolen = c; }
  if (combo) next[cmd] = combo; else delete next[cmd];
  save(next);
  return stolen;
}
export const resetKeys = () => save({});

const MODS = new Set(["Shift", "Alt", "Control", "Meta", "AltGraph", "CapsLock"]);

/** Combinación normalizada de una pulsación, o null si solo se ha pulsado un modificador. */
export function comboOf(e: KeyboardEvent | React.KeyboardEvent): string | null {
  if (MODS.has(e.key)) return null;
  const c = e.code;
  let k = /^Key([A-Z])$/.exec(c)?.[1] ?? /^Digit(\d)$/.exec(c)?.[1] ?? /^Numpad(\d)$/.exec(c)?.[1];
  if (!k) k = e.key === " " ? "Espacio" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return [(e.metaKey || e.ctrlKey) && "Mod", e.altKey && "Alt", e.shiftKey && "Shift", k].filter(Boolean).join("+");
}

/** Texto para mostrar: «Mod+Shift+K» → «Shift+⌘K» o «Shift+Ctrl+K», como en los menús. */
export function showCombo(combo: string) {
  const parts = combo.split("+");
  const key = parts.pop()!;
  const has = (m: string) => parts.includes(m);
  return `${has("Alt") ? "Alt+" : ""}${has("Shift") ? "Shift+" : ""}${has("Mod") ? mod : ""}${key}`;
}

export type Command = { id: string; label: string; path: string; sc?: string; entry?: MenuEntry; tool?: Tool };

/** Órdenes de los menús en una lista plana (con su ruta «Menú › Submenú»). */
export function menuCommands(menus: MenuDef[]): Command[] {
  const out: Command[] = [];
  const visit = (items: MenuItem[], path: string[]) => {
    for (const it of items) {
      if (it === "-") continue;
      if (isSub(it)) visit(it.items, [...path, it.sub]);
      else if (it.run) out.push({ id: `menu:${[...path, it.label].join("/")}`, label: it.label, path: path.join(" › "), sc: it.sc, entry: it });
    }
  };
  for (const m of menus) visit(m.items, [m.title]);
  return out;
}

/** Sustituye en los menús el atajo mostrado por el personalizado. */
export function applyKeyMap(menus: MenuDef[], km: KeyMap): MenuDef[] {
  if (!Object.keys(km).length) return menus;
  const visit = (items: MenuItem[], path: string[]): MenuItem[] => items.map((it) => {
    if (it === "-") return it;
    if (isSub(it)) return { ...it, items: visit(it.items, [...path, it.sub]) };
    const k = km[`menu:${[...path, it.label].join("/")}`];
    return k ? { ...it, sc: showCombo(k) } : it;
  });
  return menus.map((m) => ({ ...m, items: visit(m.items, [m.title]) }));
}
