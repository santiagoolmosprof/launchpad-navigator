/** Biblioteca propia de Clara (en este navegador): plantillas, temas e imágenes guardadas. */
import { get, set } from "idb-keyval";
import { newId } from "@/suite/storage/atelier";
import type { Deck, Theme } from "./model";

export type MyTemplate = { id: string; name: string; createdAt: string; data: Pick<Deck, "slides" | "theme" | "custom" | "footer" | "size" | "dims" | "master" | "masters" | "fonts" | "sections"> };
export type MyImage = { id: string; name: string; src: string; w: number; h: number; addedAt: string };

const K_TPL = "clara:templates", K_THEME = "clara:themes", K_IMG = "clara:images";
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());
export const onMineChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export const myTemplates = async () => ((await get(K_TPL)) as MyTemplate[] | undefined) ?? [];
export async function saveTemplate(name: string, d: Deck) {
  const data: MyTemplate["data"] = JSON.parse(JSON.stringify({ slides: d.slides.map((s) => ({ ...s, narration: undefined })), theme: d.theme, custom: d.custom, footer: d.footer, size: d.size, dims: d.dims, master: d.master, masters: d.masters, fonts: d.fonts, sections: d.sections }));
  const t: MyTemplate = { id: newId("tpl"), name: name.trim() || d.title, createdAt: new Date().toISOString(), data };
  await set(K_TPL, [...(await myTemplates()), t]);
  changed();
  return t;
}
export async function removeTemplate(id: string) { await set(K_TPL, (await myTemplates()).filter((t) => t.id !== id)); changed(); }
export async function renameTemplate(id: string, name: string) { await set(K_TPL, (await myTemplates()).map((t) => (t.id === id ? { ...t, name } : t))); changed(); }

export const myThemes = async () => ((await get(K_THEME)) as Theme[] | undefined) ?? [];
export async function saveTheme(t: Theme, name: string) {
  const th: Theme = { ...t, id: newId("theme"), name: name.trim() || t.name };
  await set(K_THEME, [...(await myThemes()), th]);
  changed();
  return th;
}
export async function removeTheme(id: string) { await set(K_THEME, (await myThemes()).filter((t) => t.id !== id)); changed(); }

const MAX_IMAGES = 80;
export const myImages = async () => ((await get(K_IMG)) as MyImage[] | undefined) ?? [];
/** Guarda una imagen en la biblioteca (si ya está, la sube al principio). */
export async function addMyImage(img: Omit<MyImage, "id" | "addedAt">) {
  const list = await myImages();
  const same = list.find((x) => x.src.length === img.src.length && x.src === img.src);
  const item: MyImage = same ? { ...same, addedAt: new Date().toISOString() } : { ...img, id: newId("img"), addedAt: new Date().toISOString() };
  await set(K_IMG, [item, ...list.filter((x) => x.id !== item.id)].slice(0, MAX_IMAGES));
  changed();
}
export async function removeMyImage(id: string) { await set(K_IMG, (await myImages()).filter((x) => x.id !== id)); changed(); }
