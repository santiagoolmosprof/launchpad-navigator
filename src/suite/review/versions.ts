/** Historial de versiones común a Folio y Guion (los datos de cada versión los pone la app). */
export interface VersionMeta { id: string; name: string; date: string; auto?: boolean }

/** Añade una versión automática si la última es antigua y el texto cambió. Devuelve la lista nueva o null. */
export function autoVersion<V extends VersionMeta>(list: V[], make: () => V, textOf: (v: V) => string, current: string, minutes = 30, keep = 10): V[] | null {
  const last = list[list.length - 1];
  if (last && Date.now() - new Date(last.date).getTime() < minutes * 60_000) return null;
  if (last && textOf(last) === current) return null;
  if (!current.trim()) return null;
  const next = [...list, make()];
  const autos = next.filter((v) => v.auto);
  if (autos.length <= keep) return next;
  const drop = new Set(autos.slice(0, autos.length - keep).map((v) => v.id));
  return next.filter((v) => !drop.has(v.id));
}
