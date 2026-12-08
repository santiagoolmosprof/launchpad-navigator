import { describe, expect, it, beforeEach } from "vitest";
import {
  DOCUMENT_TEMPLATES,
  createDocumentFromTemplate,
  loadDocumentsFromStorage,
  saveDocumentsToStorage,
} from "@/apps/folio/lib/documents";
import { sanitizeDocumentHtml } from "@/apps/folio/lib/io";

describe("Folio almacenamiento y seguridad", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("abre con la propuesta de proyecto de ejemplo en la primera apertura", () => {
    const { docs, activeId } = loadDocumentsFromStorage();
    expect(docs).toHaveLength(1);
    expect(docs[0]?.title).toBe(DOCUMENT_TEMPLATES[0]?.title);
    expect(activeId).toBe(docs[0]?.id);
  });

  it("guarda y recupera cambios locales sin perder el documento activo", () => {
    const doc = createDocumentFromTemplate(DOCUMENT_TEMPLATES[1]);
    doc.title = "Carta revisada";
    const res = saveDocumentsToStorage([doc], doc.id);
    expect(res.ok).toBe(true);

    const reloaded = loadDocumentsFromStorage();
    expect(reloaded.docs).toHaveLength(1);
    expect(reloaded.docs[0]?.title).toBe("Carta revisada");
    expect(reloaded.activeId).toBe(doc.id);
  });

  it("no sobrescribe datos corruptos al cargar", () => {
    window.localStorage.setItem("folio.documents.v1", "{corrupto");
    expect(() => loadDocumentsFromStorage()).toThrow();
    expect(window.localStorage.getItem("folio.documents.v1")).toBe("{corrupto");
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