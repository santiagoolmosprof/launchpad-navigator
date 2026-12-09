/// <reference lib="webworker" />
import nspell from "nspell";
import { encliticOk, EXTRA_WORDS } from "./rules";

/**
 * Corrector ortográfico (Hunspell es_ES con nspell) en un worker: construir el diccionario
 * tarda alrededor de un segundo y no debe bloquear la escritura.
 */
type In =
  | { type: "init"; aff: string; dic: string; personal: string[] }
  | { type: "check"; id: number; words: string[] }
  | { type: "suggest"; id: number; word: string }
  | { type: "add"; word: string }
  | { type: "remove"; word: string };

let spell: ReturnType<typeof nspell> | null = null;
let ready: Promise<void> | null = null;

const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Distancia de edición (para ordenar sugerencias). */
function dist(a: string, b: string) {
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array<number>(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0]![j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m]![n]!;
}

self.onmessage = async (e: MessageEvent<In>) => {
  const msg = e.data;
  if (msg.type === "init") {
    ready = (async () => {
      const [aff, dic] = await Promise.all([fetch(msg.aff).then((r) => r.text()), fetch(msg.dic).then((r) => r.text())]);
      spell = nspell(aff, dic);
      for (const w of [...EXTRA_WORDS, ...msg.personal]) spell.add(w);
    })();
    try { await ready; self.postMessage({ type: "ready" }); } catch (err) { self.postMessage({ type: "error", message: String(err) }); }
    return;
  }
  await ready;
  if (!spell) return;
  const ok = (w: string) => spell!.correct(w) || encliticOk(w, (x) => spell!.correct(x)) || (/['’-]/.test(w) && w.split(/['’-]/).every((p) => p.length < 2 || spell!.correct(p)));
  if (msg.type === "check") self.postMessage({ type: "check", id: msg.id, wrong: msg.words.filter((w) => !ok(w)) });
  else if (msg.type === "suggest") {
    const w = msg.word;
    // Primero las que solo difieren en tildes (el error más común), luego por parecido.
    const list = spell.suggest(w).sort((a, b) => (strip(a) === strip(w) ? 0 : 1) - (strip(b) === strip(w) ? 0 : 1) || dist(strip(a), strip(w)) - dist(strip(b), strip(w))).slice(0, 6);
    self.postMessage({ type: "suggest", id: msg.id, list });
  } else if (msg.type === "add") spell.add(msg.word);
  else if (msg.type === "remove") spell.remove(msg.word);
};
