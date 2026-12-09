import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { getSchema } from "@tiptap/core";
import { yXmlFragmentToProseMirrorRootNode } from "@tiptap/y-tiptap";
import { bindFields } from "@/suite/collab/fields";
import { htmlToNode, writeFragment } from "@/suite/collab/seed";
import { createFolioExtensions } from "@/apps/folio/lib/editor-extensions";
import { TrackChanges } from "@/apps/folio/lib/track-changes";

/** Dos réplicas conectadas: lo que cambia en una llega a la otra. */
function pair() {
  const a = new Y.Doc(), b = new Y.Doc();
  a.on("update", (u: Uint8Array, o: unknown) => { if (o !== "remote") Y.applyUpdate(b, u, "remote"); });
  b.on("update", (u: Uint8Array, o: unknown) => { if (o !== "remote") Y.applyUpdate(a, u, "remote"); });
  return [a, b] as const;
}

type Doc = { title: string; comments: { id: string }[]; pages: number };

describe("colaboración: datos compartidos campo a campo", () => {
  it("quien comparte sube sus datos y el otro los recibe", () => {
    const [a, b] = pair();
    const gotB: Partial<Doc>[] = [];
    bindFields<Doc>(a, ["title", "comments", "pages"], { title: "Propuesta", comments: [{ id: "c1" }], pages: 3 }, true, () => {});
    bindFields<Doc>(b, ["title", "comments", "pages"], { title: "Documento compartido", comments: [], pages: 1 }, false, (p) => gotB.push(p));
    expect(gotB).toEqual([{ title: "Propuesta", comments: [{ id: "c1" }], pages: 3 }]);
  });

  it("solo viajan los campos que cambian, y no vuelven a quien los cambió", () => {
    const [a, b] = pair();
    const gotA: Partial<Doc>[] = [], gotB: Partial<Doc>[] = [];
    const init = { title: "T", comments: [], pages: 1 };
    const fa = bindFields<Doc>(a, ["title", "comments", "pages"], init, true, (p) => gotA.push(p));
    bindFields<Doc>(b, ["title", "comments", "pages"], init, false, (p) => gotB.push(p));
    fa.push({ ...init, title: "Nuevo título" });
    fa.push({ ...init, title: "Nuevo título" });
    expect(gotB).toEqual([{ title: "Nuevo título" }]);
    expect(gotA).toEqual([]);
  });

  it("quien se une no pisa los datos de la sala con los suyos", () => {
    const [a, b] = pair();
    bindFields<Doc>(a, ["title", "comments", "pages"], { title: "Original", comments: [], pages: 2 }, true, () => {});
    const got: Partial<Doc>[] = [];
    bindFields<Doc>(b, ["title", "comments", "pages"], { title: "Otro", comments: [], pages: 2 }, true, (p) => got.push(p));
    expect(a.getMap("fields").get("title")).toBe(JSON.stringify("Original"));
    expect(got).toEqual([{ title: "Original" }]);
  });
});

describe("colaboración: siembra del texto", () => {
  it("el HTML de Folio se escribe en el Y.Doc y vuelve igual", () => {
    const schema = getSchema([...createFolioExtensions(), TrackChanges]);
    const [a, b] = pair();
    const html = "<h1>Título</h1><p>Hola <strong>mundo</strong></p><ul><li><p>uno</p></li></ul>";
    writeFragment(a, htmlToNode(schema, html));
    const back = yXmlFragmentToProseMirrorRootNode(b.getXmlFragment("default"), schema);
    expect(back.textContent).toBe("TítuloHola mundouno");
    expect(back.child(0).type.name).toBe("heading");
    expect(back.child(2).type.name).toBe("bulletList");
    // Volver a escribir lo mismo no cambia nada (solo se escriben las diferencias).
    let updates = 0;
    a.on("update", () => updates++);
    writeFragment(a, htmlToNode(schema, html));
    expect(updates).toBe(0);
  });
});
