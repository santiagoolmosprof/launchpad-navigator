import "fake-indexeddb/auto";
import { describe, expect, it, beforeEach } from "vitest";
import { clear } from "idb-keyval";
import {
  DOCUMENT_TEMPLATES,
  createDocumentFromTemplate,
  loadFolioDocuments,
  saveFolioDocuments,
} from "@/apps/folio/lib/documents";
import { folioFromAtelier, folioToAtelier, sanitizeDocumentHtml } from "@/apps/folio/lib/io";
import { listEntries } from "@/suite/storage/registry";
import { parseAtelier, serializeAtelier, wrapAtelier } from "@/suite/storage/atelier";

describe("Folio almacenamiento y seguridad", () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await clear();
  });

  it("abre con la propuesta de proyecto de ejemplo en la primera apertura", async () => {
    const { docs, activeId } = await loadFolioDocuments();
    expect(docs).toHaveLength(1);
    expect(docs[0]?.title).toBe(DOCUMENT_TEMPLATES[0]?.title);
    expect(activeId).toBe(docs[0]?.id);
    expect((await listEntries("folio")).map((e) => e.id)).toEqual([docs[0]?.id]);
  });

  it("guarda solo lo que cambia y recupera el documento activo", async () => {
    const first = await loadFolioDocuments();
    const doc = createDocumentFromTemplate(DOCUMENT_TEMPLATES[1]);
    doc.title = "Carta revisada";
    const saved = new Map(first.docs.map((d) => [d.id, d]));
    const res = await saveFolioDocuments([doc], doc.id, saved);
    expect(res.ok).toBe(true);
    const reloaded = await loadFolioDocuments();
    expect(reloaded.docs).toHaveLength(1);
    expect(reloaded.docs[0]?.title).toBe("Carta revisada");
    expect(reloaded.activeId).toBe(doc.id);
  });

  it("migra los documentos de localStorage sin borrarlos", async () => {
    const doc = createDocumentFromTemplate(DOCUMENT_TEMPLATES[2]);
    window.localStorage.setItem("folio.documents.v1", JSON.stringify([doc]));
    const { docs } = await loadFolioDocuments();
    expect(docs.map((d) => d.id)).toEqual([doc.id]);
    expect(window.localStorage.getItem("folio.documents.v1")).not.toBeNull();
  });

  it("no sobrescribe datos antiguos dañados", async () => {
    window.localStorage.setItem("folio.documents.v1", "{corrupto");
    await expect(loadFolioDocuments()).rejects.toThrow();
    expect(window.localStorage.getItem("folio.documents.v1")).toBe("{corrupto");
  });

  it("exporta y abre .atelier saneando el contenido", () => {
    const doc = createDocumentFromTemplate(DOCUMENT_TEMPLATES[1]);
    const file = parseAtelier(serializeAtelier(folioToAtelier(doc)));
    expect(folioFromAtelier(file).content).toBe(sanitizeDocumentHtml(doc.content));
    const evil = { ...file, payload: { content: '<p>Hola</p><img src=x onerror="alert(1)"><script>alert(2)</script>' } };
    const opened = folioFromAtelier(evil);
    expect(opened.content).toContain("<p>Hola</p>");
    expect(opened.content).not.toMatch(/onerror|<script/);
  });

  it("abre un guion como documento con formato de guion", () => {
    const now = new Date().toISOString();
    const f = wrapAtelier("guion", { id: "g1", title: "Prueba", createdAt: now, updatedAt: now }, { author: "Ana", blocks: [{ type: "sceneHeading", text: "int. casa - día" }, { type: "character", text: "ana" }, { type: "dialogue", text: "Hola." }] });
    const doc = folioFromAtelier(f);
    expect(doc.content).toContain('data-script="sceneHeading"');
    expect(doc.content).toContain('data-script="dialogue"');
    expect(doc.content).toContain("INT. CASA - DÍA");
    expect(doc.pageSettings.size).toBe("letter");
  });

  it("sanitiza scripts y bloquea imágenes externas en HTML importado", () => {
    const clean = sanitizeDocumentHtml(
      '<h1>Título</h1><script>alert(1)</script><img src="https://example.com/x.png" /><p>Texto</p>',
    );
    expect(clean).toContain("<h1>Título</h1>");
    expect(clean).toContain("<p>Texto</p>");
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("example.com");
  });
});