import type * as Y from "yjs";

/**
 * Datos del documento que no son el texto (título, comentarios, ajustes de página, personajes…):
 * se comparten campo a campo en un Y.Map. Si dos personas cambian el mismo campo a la vez, gana
 * el último; el texto, en cambio, se mezcla letra a letra con Yjs.
 */
const LOCAL = "fields-local";

export interface FieldBinding<T> {
  /** Llamar cuando cambian los datos locales: sube los campos que han cambiado. */
  push(value: T): void;
  destroy(): void;
}

export function bindFields<T extends object>(
  ydoc: Y.Doc,
  keys: readonly (keyof T & string)[],
  initial: T,
  /** Al empezar: si la sala no tiene datos, se suben los locales (solo quien comparte). */
  seed: boolean,
  apply: (patch: Partial<T>) => void,
): FieldBinding<T> {
  const map = ydoc.getMap<string>("fields");
  const last = new Map<string, string>();
  const json = (v: unknown) => JSON.stringify(v ?? null);

  const push = (value: T) => {
    const changed = keys.filter((k) => json(value[k]) !== last.get(k));
    if (!changed.length) return;
    ydoc.transact(() => {
      for (const k of changed) { const j = json(value[k]); last.set(k, j); map.set(k, j); }
    }, LOCAL);
  };

  const read = (only?: Iterable<string>) => {
    const patch: Partial<T> = {};
    let any = false;
    for (const k of only ?? keys) {
      if (!keys.includes(k as keyof T & string)) continue;
      const j = map.get(k);
      if (j === undefined || j === last.get(k)) continue;
      last.set(k, j);
      try { (patch as Record<string, unknown>)[k] = JSON.parse(j); any = true; } catch { /* dato dañado: se ignora */ }
    }
    if (any) apply(patch);
  };

  if (map.size === 0 && seed) push(initial);
  else {
    for (const k of keys) last.set(k, json(initial[k]));
    read();
    // Campos que la sala aún no tiene (de una versión anterior de la app): se suben los locales.
    if (seed) {
      const missing = keys.filter((k) => map.get(k) === undefined);
      if (missing.length) ydoc.transact(() => { for (const k of missing) map.set(k, json(initial[k])); }, LOCAL);
    }
  }
  const observer = (ev: Y.YMapEvent<string>, tr: Y.Transaction) => { if (tr.origin !== LOCAL) read(ev.keysChanged); };
  map.observe(observer);
  return { push, destroy: () => map.unobserve(observer) };
}
