/**
 * Goya dentro de Gremio: menú principal (plantillas de lienzo y «Mis cuadros») y el editor.
 *
 * El editor y sus motores vienen del paquete GOYA y conservan su almacén local
 * (IndexedDB `gremio-paint`), de modo que los cuadros guardados antes en este mismo origen
 * se siguen abriendo. Cada guardado se refleja además en el registro común de la suite,
 * con su miniatura, para que aparezca en Recientes de la portada.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppFrame } from "@/suite/shell/AppShell";
import { Library } from "@/suite/shell/Library";
import { listEntries, menuRequested, clearMenuParam, onRegistryChange, removeEntry, takeDocParam, upsertEntry, type SuiteEntry } from "@/suite/storage/registry";
import { locale, tt } from "@/suite/i18n";
import { ES_NAMES } from "./es";
import { setNamer } from "./engine/names";
import { translateTree } from "./translate";
import { GoyaEditor, type GoyaIntent } from "./GoyaEditor";
import { blank } from "./workspace";
import { importImage, onSaved, openNative, paperLayer, recent, removeLocal, restore, saveLocal } from "./engine/files";
import type { PaintDocument } from "./engine/document";
import { importOpenRaster } from "./engine/openraster";

type Preset = { id: string; name: string; description: string; tag: string; w: number; h: number; dpi: number; paper: string | null };

const PRESETS: Preset[] = [
  { id: "blank", name: tt("Lienzo transparente"), description: tt("4096 × 4096 px con fondo transparente."), tag: tt("LIENZO"), w: 4096, h: 4096, dpi: 300, paper: null },
  { id: "a4", name: tt("Ilustración A4"), description: tt("2480 × 3508 px a 300 ppp, papel blanco."), tag: tt("IMPRESIÓN"), w: 2480, h: 3508, dpi: 300, paper: "#ffffff" },
  { id: "square", name: tt("Cuadrado"), description: tt("2048 × 2048 px para redes y portadas."), tag: tt("REDES"), w: 2048, h: 2048, dpi: 144, paper: "#ffffff" },
  { id: "hd", name: tt("Pantalla 16:9"), description: tt("3840 × 2160 px para fondos y fotogramas."), tag: tt("PANTALLA"), w: 3840, h: 2160, dpi: 144, paper: "#ffffff" },
  { id: "portrait", name: tt("Retrato"), description: tt("3000 × 4000 px, proporción 3:4."), tag: tt("PINTURA"), w: 3000, h: 4000, dpi: 300, paper: "#f4efe6" },
  { id: "texture", name: tt("Textura"), description: tt("1024 × 1024 px transparente para patrones."), tag: tt("TEXTURA"), w: 1024, h: 1024, dpi: 72, paper: null },
  { id: "sample", name: tt("Estudio alpino"), description: tt("Fotografía de ejemplo con una capa para pintar."), tag: tt("EJEMPLO"), w: 0, h: 0, dpi: 0, paper: null },
];

// En español, los nombres que crea el motor («Capa 2», «Sin título»…) también
if (locale() === "es") setNamer((t) => ES_NAMES[t] ?? t);

const fmt = (p: Preset) => (p.w ? `${p.w} × ${p.h} px` : tt("Imagen de ejemplo"));

/** Miniatura JPEG con fondo de cuadros claros (para que se lea la transparencia). */
function thumbOf(doc: PaintDocument) {
  const w = 480, h = 320;
  const out = document.createElement("canvas");
  out.width = w; out.height = h;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#f3f0ea"; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#e4dfd6";
  for (let y = 0; y < h; y += 16) for (let x = (y / 16) % 2 ? 16 : 0; x < w; x += 32) ctx.fillRect(x, y, 16, 16);
  // Rellena la tarjeta: recorte centrado, como el resto de miniaturas de Gremio
  const scale = Math.max(w / doc.width, h / doc.height);
  const tw = Math.ceil(doc.width * scale), th = Math.ceil(doc.height * scale);
  ctx.drawImage(doc.thumbnail(undefined, tw, th), (w - tw) / 2, (h - th) / 2);
  return out.toDataURL("image/jpeg", 0.82);
}

async function syncEntry(doc: PaintDocument) {
  let thumb: string | undefined;
  try { thumb = thumbOf(doc); } catch { /* sin miniatura */ }
  const layers = doc.layers.filter((l) => !l.group).length;
  await upsertEntry({
    id: doc.id, kind: "foto", title: doc.name, updatedAt: new Date().toISOString(), thumb,
    meta: `${doc.width} × ${doc.height} · ${layers === 1 ? tt("1 capa") : tt("{0} capas", layers)}`,
  });
}

/** Cuadros guardados por GOYA antes de la integración que aún no están en el registro común. */
async function adoptLegacy(known: SuiteEntry[]) {
  const ids = new Set(known.map((e) => e.id));
  const missing = (await recent()).filter((f) => !ids.has(f.id));
  for (const data of missing) {
    try { await syncEntry(await restore(data)); } catch { /* documento ilegible: se deja en su almacén */ }
  }
  return missing.length > 0;
}

export default function GoyaApp() {
  const nav = useNavigate();
  const [view, setView] = useState<"library" | "editor">(() => (menuRequested() ? "library" : "editor"));
  const [intent, setIntent] = useState<GoyaIntent | undefined>(() => {
    const doc = takeDocParam();
    return doc ? { doc } : undefined;
  });
  const [items, setItems] = useState<SuiteEntry[]>([]);
  const editorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (view !== "editor" || locale() !== "es" || !editorRef.current) return;
    return translateTree(editorRef.current);
  }, [view]);

  useEffect(() => { clearMenuParam(); }, []);
  useEffect(() => {
    onSaved((doc) => { void syncEntry(doc); });
    return () => onSaved(undefined);
  }, []);

  const refresh = useCallback(async () => {
    const list = await listEntries("foto");
    if (await adoptLegacy(list)) setItems(await listEntries("foto"));
    else setItems(list);
  }, []);
  useEffect(() => { void refresh(); return onRegistryChange(() => void refresh()); }, [refresh]);

  const openEditor = (next: GoyaIntent) => { setIntent(next); setView("editor"); };

  const create = (templateId?: string) => {
    const p = PRESETS.find((x) => x.id === templateId) ?? PRESETS[0];
    if (p.id === "sample") {
      openEditor({ sample: true });
      return;
    }
    openEditor({
      create: () => {
        const doc = blank(p.name, p.w, p.h, p.dpi);
        doc.layers[0].name = tt("Capa de pintura");
        if (p.paper) doc.layers.unshift(paperLayer(p.w, p.h, p.paper));
        return doc;
      },
    });
  };

  const importFile = async (file: File) => {
    try {
      const name = file.name.replace(/\.[^.]+$/, "");
      const doc = /\.ora$/i.test(file.name) ? await importOpenRaster(file, name) : /\.(goya|gremio)$/i.test(file.name) ? await openNative(file) : await importImage(file, name);
      await saveLocal(doc);
      openEditor({ doc: doc.id });
    } catch { /* el editor informa de los formatos que no puede abrir */ }
  };

  if (view === "library") {
    return (
      <AppFrame app="foto" title={tt("Mis cuadros")}>
        <Library
          app="foto" heading={tt("Mis cuadros")} newLabel={tt("Nuevo cuadro")}
          back={{ label: tt("Volver al cuadro"), onClick: () => setView("editor") }}
          thumb="doc"
          items={items.map((e) => ({ id: e.id, title: e.title, updatedAt: e.updatedAt, meta: e.meta, thumb: e.thumb }))}
          templates={PRESETS.map((p) => ({ id: p.id, name: p.name, description: p.description, tag: p.tag, kind: fmt(p) }))}
          accept=".ora,.goya,image/png,image/jpeg,image/webp,image/avif,image/bmp,image/gif"
          onImport={(f) => void importFile(f)}
          onOpen={(id) => openEditor({ doc: id })}
          onCreate={create}
          onRename={async (id, title) => {
            const data = (await recent()).find((f) => f.id === id);
            if (!data) return;
            const doc = await restore(data);
            doc.name = title;
            await saveLocal(doc);
          }}
          onDuplicate={async (id) => {
            const data = (await recent()).find((f) => f.id === id);
            if (!data) return;
            const doc = await restore({ ...data, id: crypto.randomUUID(), name: tt("{0} (copia)", data.name) });
            doc.id = crypto.randomUUID();
            await saveLocal(doc);
          }}
          onDelete={async (id) => { await removeLocal(id); await removeEntry("foto", id); }}
        />
      </AppFrame>
    );
  }

  return (
    <div ref={editorRef} className="fixed inset-0">
      <GoyaEditor intent={intent} onHome={() => setView("library")} onGremio={() => nav("/")} />
    </div>
  );
}
