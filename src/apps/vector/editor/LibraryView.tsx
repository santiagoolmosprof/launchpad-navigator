import { useEffect, useState } from "react";
import { ActionButton, AppHeader } from "@/suite/shell/AppShell";
import { Library, type LibraryItem, type LibraryTemplate } from "@/suite/shell/Library";
import { tt } from "@/suite/i18n";
import * as A from "./actions";
import { duplicateRecent, listRecents, openRecent, removeRecent, renameRecent } from "./files";
import { blankDoc, sampleDoc } from "./sample";
import { ed, useEd } from "./store";

/** Plantillas de Gaudí: tamaño de la mesa de trabajo de cada tipo de proyecto. */
const TEMPLATES: (LibraryTemplate & { size?: [number, number] })[] = [
  { id: "illustration", name: tt("Ilustración libre"), kind: tt("Lienzo personalizable"), description: tt("Crea sin restricciones."), tag: tt("Ilustración"), size: [1600, 1200] },
  { id: "poster", name: tt("Póster editorial"), kind: tt("Composición vertical"), description: tt("Formatos A2, A3 y A4."), tag: tt("Impresión"), size: [842, 1191] },
  { id: "identity", name: tt("Identidad visual"), kind: tt("Logotipos y marca"), description: tt("Mesas de trabajo múltiples."), tag: tt("Branding"), size: [1200, 800] },
  { id: "icons", name: tt("Iconografía"), kind: tt("Retícula de iconos"), description: tt("Diseño modular y escalable."), tag: tt("Iconos"), size: [512, 512] },
  { id: "social", name: tt("Redes sociales"), kind: tt("Contenido digital"), description: tt("Formatos cuadrados y verticales."), tag: tt("Digital"), size: [1080, 1080] },
  { id: "ui", name: tt("Diseño de interfaces"), kind: tt("Pantallas y componentes"), description: tt("Escritorio, móvil y tableta."), tag: tt("UI"), size: [1440, 1024] },
  { id: "sample", name: tt("Póster Vector"), kind: tt("Proyecto de ejemplo"), description: tt("Explora las herramientas de Gaudí."), tag: tt("Ejemplo") },
];

/** «Mis proyectos» de Gaudí: la misma biblioteca de Gremio que en Pardo y Lope. */
export function LibraryView({ onClose, onImport }: { onClose: () => void; onImport: (f: File) => void }) {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const current = useEd((s) => s.doc.id);
  const reload = () => void listRecents().then((list) => setItems(list.map((r) => ({ id: r.id, title: r.name, updatedAt: r.updated, thumb: r.thumb, meta: r.file }))));
  useEffect(reload, []);
  const done = () => { onClose(); setTimeout(A.fitArtboard, 30); };

  return (
    <div className="vs-library">
      <AppHeader app="vector" title={tt("Mis proyectos")} onAppClick={current ? onClose : undefined}
        actions={<ActionButton onClick={onClose}>{tt("Volver al dibujo")}</ActionButton>} />
      <Library
        app="vector" heading={tt("Mis proyectos")} newLabel={tt("Nuevo proyecto")} items={items} templates={TEMPLATES}
        accept=".gremio,.atelier,.json,.svg,.pdf,.ai" onImport={(f) => { onImport(f); onClose(); }}
        onOpen={(id) => { if (id === current) return done(); void openRecent(id).then(done); }}
        onCreate={(tid) => {
          const t = TEMPLATES.find((x) => x.id === tid);
          if (tid === "sample") ed().loadDoc(sampleDoc());
          else if (t?.size) ed().loadDoc(blankDoc(t.name, t.size[0], t.size[1]));
          else { ed().setUI({ dialog: "new" }); onClose(); return; }
          done();
        }}
        onRename={(id, title) => void renameRecent(id, title).then(() => setTimeout(reload, 50))}
        onDuplicate={(id) => void duplicateRecent(id).then(reload)}
        onDelete={(id) => void removeRecent(id).then(reload)}
      />
    </div>
  );
}
