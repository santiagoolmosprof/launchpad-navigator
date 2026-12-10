/** Guardado de las presentaciones de Clara en el almacén común de la suite. */
import { docStore } from "@/suite/storage/registry";
import { newId, wrapAtelier, type AtelierFile } from "@/suite/storage/atelier";
import { tt } from "@/suite/i18n";
import { THEMES, plain, slideTitle, type Deck, type Slide, type ThemeId } from "./model";
import { deckThumb } from "./raster";

export const store = docStore<Deck>("diapositivas");

export function newDeck(title: string, slides: Slide[], theme: ThemeId = "gremio"): Deck {
  const now = new Date().toISOString();
  return { id: newId("pres"), title, theme, slides, createdAt: now, updatedAt: now };
}

export function preview(d: Deck): string {
  return d.slides.map((s) => [slideTitle(s), ...s.els.filter((e) => e.role !== "title" && "html" in e).map((e) => ("html" in e ? plain(e.html) : ""))].join(" ")).join(" · ").replace(/\s+/g, " ").slice(0, 300);
}

export async function saveDeck(d: Deck) {
  await store.put(d, {
    title: d.title || tt("Presentación sin título"),
    updatedAt: d.updatedAt,
    createdAt: d.createdAt,
    preview: preview(d),
    thumb: await deckThumb(d),
    meta: d.slides.length === 1 ? tt("1 diapositiva") : tt("{0} diapositivas", d.slides.length),
  });
}

export const toAtelier = (d: Deck): AtelierFile<{ slides: Slide[]; theme: ThemeId }> =>
  wrapAtelier("diapositivas", { id: d.id, title: d.title, createdAt: d.createdAt, updatedAt: d.updatedAt, preview: preview(d) }, { slides: d.slides, theme: d.theme });

export function fromAtelier(f: AtelierFile): Deck {
  const p = f.payload as { slides?: Slide[]; theme?: ThemeId };
  if (!Array.isArray(p?.slides) || !p.slides.length) throw new Error(tt("El archivo no contiene diapositivas."));
  return { id: f.id, title: f.title, theme: p.theme && THEMES[p.theme] ? p.theme : "gremio", slides: p.slides.map((s) => ({ ...s, els: Array.isArray(s.els) ? s.els : [], notes: s.notes ?? "" })), createdAt: f.createdAt, updatedAt: f.updatedAt };
}
