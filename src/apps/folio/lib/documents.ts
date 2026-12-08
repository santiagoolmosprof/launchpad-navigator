export type PageSize = "a4" | "letter";
export type PageOrientation = "portrait" | "landscape";
export type MarginPreset = "normal" | "narrow" | "wide";
export type SaveStatus = "saved" | "saving" | "error";

export interface PageSettings {
  size: PageSize;
  orientation: PageOrientation;
  margins: MarginPreset;
}

export interface FolioDocument {
  id: string;
  title: string;
  content: string;
  pageSettings: PageSettings;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentTemplate {
  id: "propuesta" | "carta" | "acta";
  name: string;
  description: string;
  title: string;
  content: string;
}

export const DEFAULT_PAGE_SETTINGS: PageSettings = {
  size: "a4",
  orientation: "portrait",
  margins: "normal",
};

export const PAGE_DIMENSIONS_PX: Record<PageSize, { width: number; height: number; label: string }> = {
  a4: { width: 794, height: 1123, label: "A4 (210 × 297 mm)" },
  letter: { width: 816, height: 1056, label: "Letter (216 × 279 mm)" },
};

export const MARGIN_PX: Record<MarginPreset, { value: number; dxa: number; label: string }> = {
  normal: { value: 84, dxa: 1440, label: "Normal (2,5 cm)" },
  narrow: { value: 48, dxa: 720, label: "Estrecho (1,27 cm)" },
  wide: { value: 116, dxa: 1980, label: "Ancho (3,5 cm)" },
};

export function getSheetDimensions(settings: PageSettings): { width: number; minHeight: number; padding: number } {
  const base = PAGE_DIMENSIONS_PX[settings.size];
  const isLandscape = settings.orientation === "landscape";
  return {
    width: isLandscape ? base.height : base.width,
    minHeight: isLandscape ? base.width : base.height,
    padding: MARGIN_PX[settings.margins].value,
  };
}

export const DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    id: "propuesta",
    name: "Propuesta de proyecto",
    description: "Estructura ejecutiva con objetivos, alcance, cronograma y presupuesto.",
    title: "Propuesta de proyecto — Portal de Clientes",
    content: `<h1>Propuesta de proyecto: Portal de Clientes</h1>
<p><strong>Cliente:</strong> Grupo Meridiano S.L. · <strong>Fecha:</strong> Diciembre de 2026 · <strong>Versión:</strong> 1.0</p>
<h2>1. Resumen ejecutivo</h2>
<p>Esta propuesta describe el diseño y desarrollo de un portal web unificado para que los clientes de Grupo Meridiano consulten pedidos, descarguen facturas y gestionen incidencias sin depender de correos manuales.</p>
<h2>2. Objetivos clave</h2>
<ul>
  <li>Reducir en un 40% las consultas repetitivas al equipo de soporte.</li>
  <li>Centralizar la documentación comercial y el estado de envíos en un solo espacio.</li>
  <li>Ofrecer acceso seguro desde escritorio y tableta con tiempos de carga inferiores a 2 segundos.</li>
</ul>
<h2>3. Alcance y fases</h2>
<table>
  <tbody>
    <tr>
      <th>Fase</th>
      <th>Entregable principal</th>
      <th>Duración</th>
    </tr>
    <tr>
      <td>1. Descubrimiento</td>
      <td>Mapa de flujos, arquitectura y prototipo navegable</td>
      <td>2 semanas</td>
    </tr>
    <tr>
      <td>2. Desarrollo</td>
      <td>Panel de pedidos, facturación y centro de soporte</td>
      <td>5 semanas</td>
    </tr>
    <tr>
      <td>3. Validación y despliegue</td>
      <td>Pruebas con usuarios piloto y puesta en producción</td>
      <td>2 semanas</td>
    </tr>
  </tbody>
</table>
<h2>4. Próximos pasos</h2>
<ol>
  <li>Revisar el alcance y confirmar prioridades con el equipo directivo.</li>
  <li>Validar el calendario de hitos y el presupuesto asignado.</li>
  <li>Celebrar la reunión de arranque del proyecto.</li>
</ol>`,
  },
  {
    id: "carta",
    name: "Carta",
    description: "Carta formal con membrete, fecha, cuerpo estructurado y firma.",
    title: "Carta formal",
    content: `<p style="text-align: right">Madrid, 2 de diciembre de 2026</p>
<p><strong>Estimada Laura Méndez,</strong><br/>Directora de Operaciones · Talleres Norte S.A.</p>
<h2>Asunto: Confirmación de colaboración anual</h2>
<p>Le escribo para agradecer la reunión mantenida la semana pasada y confirmar nuestro interés en renovar el acuerdo de suministro técnico para el próximo ejercicio.</p>
<p>Durante los últimos doce meses hemos optimizado los plazos de entrega y reducido las incidencias en planta. Adjuntamos el calendario propuesto para las revisiones trimestrales y quedamos a su disposición para ajustar cualquier detalle operativo.</p>
<p>Sin otro particular, reciba un cordial saludo.</p>
<p><strong>Elena Navarro</strong><br/>Responsable de Cuentas</p>`,
  },
  {
    id: "acta",
    name: "Acta de reunión",
    description: "Registro de asistentes, temas tratados, acuerdos y responsables.",
    title: "Acta de reunión semanal",
    content: `<h1>Acta de reunión — Seguimiento de producto</h1>
<p><strong>Fecha:</strong> 2 de diciembre de 2026 · <strong>Hora:</strong> 10:00 – 10:45 · <strong>Lugar:</strong> Sala 3 / Videollamada</p>
<h2>Asistentes</h2>
<ul>
  <li>Carlos Ruiz (Coordinación)</li>
  <li>Marta Solís (Diseño)</li>
  <li>Javier Paredes (Ingeniería)</li>
</ul>
<h2>Temas tratados</h2>
<ol>
  <li>Revisión del avance del módulo de Documentos y pruebas de exportación.</li>
  <li>Priorización de mejoras de accesibilidad y atajos de teclado.</li>
  <li>Planificación de la siguiente iteración con usuarios internos.</li>
</ol>
<h2>Acuerdos y tareas</h2>
<table>
  <tbody>
    <tr>
      <th>Acción</th>
      <th>Responsable</th>
      <th>Fecha límite</th>
    </tr>
    <tr>
      <td>Validar estilos de impresión en A4 y Letter</td>
      <td>Marta Solís</td>
      <td>5 dic 2026</td>
    </tr>
    <tr>
      <td>Completar pruebas de importación DOCX</td>
      <td>Javier Paredes</td>
      <td>8 dic 2026</td>
    </tr>
  </tbody>
</table>`,
  },
];

const STORAGE_DOCS_KEY = "folio.documents.v1";
const STORAGE_ACTIVE_KEY = "folio.activeDocId.v1";

export function generateDocId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `doc_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
}

export function createDocumentFromTemplate(template?: DocumentTemplate): FolioDocument {
  const now = new Date().toISOString();
  return {
    id: generateDocId(),
    title: template ? template.title : "Documento sin título",
    content: template ? template.content : "<p></p>",
    pageSettings: { ...DEFAULT_PAGE_SETTINGS },
    createdAt: now,
    updatedAt: now,
  };
}

export function loadDocumentsFromStorage(): { docs: FolioDocument[]; activeId: string | null } {
  if (typeof window === "undefined") {
    return { docs: [], activeId: null };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_DOCS_KEY);
    const savedActive = window.localStorage.getItem(STORAGE_ACTIVE_KEY);
    if (!raw) {
      const initial = createDocumentFromTemplate(DOCUMENT_TEMPLATES[0]);
      saveDocumentsToStorage([initial], initial.id);
      return { docs: [initial], activeId: initial.id };
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || !parsed.every(isStoredDocument)) {
      throw new Error("Los documentos locales no se pudieron leer. No se han sobrescrito. Exporta una copia de seguridad antes de borrar el almacenamiento del navegador.");
    }
    const docs = parsed as FolioDocument[];
    const activeExists = savedActive && docs.some((d) => d.id === savedActive);
    return {
      docs,
      activeId: activeExists ? savedActive : (docs[0]?.id ?? null),
    };
  } catch (error) {
    throw error instanceof Error ? error : new Error("No se pudo acceder al almacenamiento local.");
  }
}

function isStoredDocument(value: unknown): value is FolioDocument {
  if (!value || typeof value !== "object") return false;
  const d = value as Record<string, unknown>;
  const settings = d["pageSettings"] as Record<string, unknown> | undefined;
  return typeof d["id"] === "string" && typeof d["title"] === "string" && typeof d["content"] === "string" && typeof d["createdAt"] === "string" && typeof d["updatedAt"] === "string" && !!settings && ["a4", "letter"].includes(String(settings["size"])) && ["portrait", "landscape"].includes(String(settings["orientation"])) && ["normal", "narrow", "wide"].includes(String(settings["margins"]));
}

export function saveDocumentsToStorage(
  docs: FolioDocument[],
  activeId: string | null,
): { ok: true } | { ok: false; error: string } {
  if (typeof window === "undefined") return { ok: true };
  try {
    window.localStorage.setItem(STORAGE_DOCS_KEY, JSON.stringify(docs));
    if (activeId) {
      window.localStorage.setItem(STORAGE_ACTIVE_KEY, activeId);
    } else {
      window.localStorage.removeItem(STORAGE_ACTIVE_KEY);
    }
    return { ok: true };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "No se pudo guardar en el almacenamiento local.";
    return { ok: false, error: message };
  }
}

export function stripHtmlToText(html: string): string {
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return (doc.body.textContent ?? "").replace(/\s+/g, " ").trim();
  }
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}