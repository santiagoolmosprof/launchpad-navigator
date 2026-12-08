import affUrl from "../../../node_modules/dictionary-es/index.aff?url";
import dicUrl from "../../../node_modules/dictionary-es/index.dic?url";

/**
 * Cliente del corrector ortográfico común de la suite (español). Mantiene una caché de
 * palabras ya comprobadas, el diccionario personal (compartido por todas las apps, en
 * localStorage) y la lista de palabras omitidas en esta sesión.
 */
const PREF = "atelier:spell";
const DICT = "atelier:dictionary";
const listeners = new Set<() => void>();
const cache = new Map<string, boolean>();
const ignored = new Set<string>();
let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, (v: unknown) => void>();

export const spellEnabled = () => { try { return localStorage.getItem(PREF) !== "off"; } catch { return true; } };
export function setSpellEnabled(on: boolean) {
  try { localStorage.setItem(PREF, on ? "on" : "off"); } catch { /* sin almacenamiento */ }
  listeners.forEach((l) => l());
}
export function personalWords(): string[] {
  try { const v = JSON.parse(localStorage.getItem(DICT) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; }
}
function savePersonal(list: string[]) { try { localStorage.setItem(DICT, JSON.stringify([...new Set(list)].sort((a, b) => a.localeCompare(b, "es")))); } catch { /* sin almacenamiento */ } }

/** Cambios en el corrector (activar, diccionario, palabras nuevas comprobadas). */
export function onSpellChange(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
const notify = () => listeners.forEach((l) => l());

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./spell.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<{ type: string; id?: number; wrong?: string[]; list?: string[] }>) => {
    const m = e.data;
    if (m.id != null) { pending.get(m.id)?.(m.type === "check" ? m.wrong : m.list); pending.delete(m.id); }
  };
  worker.postMessage({ type: "init", aff: new URL(affUrl, location.href).href, dic: new URL(dicUrl, location.href).href, personal: personalWords() });
  return worker;
}
const ask = <T>(msg: Record<string, unknown>) => new Promise<T>((resolve) => { const id = ++seq; pending.set(id, resolve as (v: unknown) => void); getWorker().postMessage({ ...msg, id }); });

/** Palabras que no se deben marcar nunca (números, siglas, direcciones…). */
export function skipWord(w: string) {
  return w.length < 2 || /\d/.test(w) || (w.length > 1 && w === w.toUpperCase() && /\p{Lu}/u.test(w)) || ignored.has(w);
}

/** ¿Está mal escrita? undefined si aún no se sabe (se comprobará). */
export const isWrong = (w: string) => (skipWord(w) ? false : cache.has(w) ? !cache.get(w) : undefined);

/** Comprueba las palabras que aún no estén en la caché; avisa si alguna resultó incorrecta. */
export async function checkWords(words: Iterable<string>) {
  const todo = [...new Set(words)].filter((w) => !skipWord(w) && !cache.has(w));
  if (!todo.length) return;
  for (let i = 0; i < todo.length; i += 2000) {
    const chunk = todo.slice(i, i + 2000);
    const wrong = new Set(await ask<string[]>({ type: "check", words: chunk }));
    for (const w of chunk) cache.set(w, !wrong.has(w));
  }
  notify();
}

export const suggestions = (word: string) => ask<string[]>({ type: "suggest", word });

export function addToDictionary(word: string) {
  savePersonal([...personalWords(), word]);
  getWorker().postMessage({ type: "add", word });
  cache.set(word, true);
  notify();
}
export function removeFromDictionary(word: string) {
  savePersonal(personalWords().filter((w) => w !== word));
  getWorker().postMessage({ type: "remove", word });
  cache.delete(word);
  notify();
}
export function ignoreWord(word: string) { ignored.add(word); notify(); }

/** Palabras de un texto con su posición (letras, apóstrofos y guiones internos). */
export function* words(text: string): Generator<{ word: string; index: number }> {
  const re = /[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*/gu;
  for (let m = re.exec(text); m; m = re.exec(text)) yield { word: m[0], index: m.index };
}
