import { get as idbGet, set as idbSet } from "idb-keyval";
import { newId } from "@/suite/storage/atelier";
import { docStore } from "@/suite/storage/registry";
import type { DocStyles } from "./styles";
import type { DocComment } from "@/suite/review/comments";
import type { VersionMeta } from "@/suite/review/versions";
import type { CiteStyle, Source } from "./citations";
import type { MergeData } from "./merge";
import { tt } from "@/suite/i18n";
export type PageSize = "a4" | "letter";
export type PageOrientation = "portrait" | "landscape";
export type MarginPreset = "normal" | "narrow" | "wide";
export type SaveStatus = "saved" | "saving" | "error";

export interface PageSettings {
  size: PageSize;
  orientation: PageOrientation;
  margins: MarginPreset;
  /** Encabezado y pie («|» separa izquierda | centro | derecha; admite {página}, {páginas}, {título}, {fecha}). */
  header?: string;
  footer?: string;
  /** Sin encabezado ni pie en la primera página. */
  differentFirst?: boolean;
}

export interface FolioDocument {
  id: string;
  title: string;
  content: string;
  pageSettings: PageSettings;
  /** Estilos con nombre redefinidos en este documento (los que no aparecen usan los de Folio). */
  styles?: DocStyles;
  /** Comentarios anclados al texto (panel de revisión común de la suite). */
  comments?: DocComment[];
  /** Historial de versiones guardadas (manuales y automáticas). */
  versions?: FolioVersion[];
  /** Control de cambios activado en este documento. */
  trackChanges?: boolean;
  /** Documento compartido para editar a la vez (sala de colaboración). */
  collab?: { room: string; server?: string; host?: boolean };
  /** Fuentes de las citas y estilo de cita (APA, Chicago, MLA o IEEE). */
  sources?: Source[];
  citeStyle?: CiteStyle;
  /** Datos de la combinación de correspondencia. */
  merge?: MergeData;
  createdAt: string;
  updatedAt: string;
}

export interface FolioVersion extends VersionMeta { title: string; content: string }

export interface DocumentTemplate {
  id: string;
  name: string;
  description: string;
  title: string;
  content: string;
  pageSettings?: PageSettings;
  styles?: DocStyles;
  sources?: Source[];
  citeStyle?: CiteStyle;
  merge?: MergeData;
  /** Plantilla guardada por el usuario. */
  user?: boolean;
}

export const DEFAULT_PAGE_SETTINGS: PageSettings = {
  size: "a4",
  orientation: "portrait",
  margins: "normal",
};

export const PAGE_DIMENSIONS_PX: Record<PageSize, { width: number; height: number; label: string }> = {
  a4: { width: 794, height: 1123, label: tt("A4 (210 × 297 mm)") },
  letter: { width: 816, height: 1056, label: tt("Letter (216 × 279 mm)") },
};

export const MARGIN_PX: Record<MarginPreset, { value: number; dxa: number; label: string }> = {
  normal: { value: 84, dxa: 1440, label: tt("Normal (2,5 cm)") },
  narrow: { value: 48, dxa: 720, label: tt("Estrecho (1,27 cm)") },
  wide: { value: 116, dxa: 1980, label: tt("Ancho (3,5 cm)") },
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
    name: tt("Propuesta de proyecto"),
    description: tt("Estructura ejecutiva con objetivos, alcance, cronograma y presupuesto."),
    title: tt("Propuesta de proyecto — Portal de Clientes"),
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
    name: tt("Carta"),
    description: tt("Carta formal con membrete, fecha, cuerpo estructurado y firma."),
    title: tt("Carta formal"),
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
    name: tt("Acta de reunión"),
    description: tt("Registro de asistentes, temas tratados, acuerdos y responsables."),
    title: tt("Acta de reunión semanal"),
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
  {
    id: "academico",
    name: tt("Trabajo académico"),
    description: tt("Portada, resumen, citas en APA, una ecuación numerada y bibliografía automática."),
    title: tt("El guion como documento técnico"),
    citeStyle: "apa",
    sources: [
      { id: "src-field", type: "book", authors: [{ family: "Field", given: "Syd" }], title: tt("El manual del guionista"), publisher: "Plot Ediciones", place: "Madrid", year: "1995" },
      { id: "src-ruiz", type: "article", authors: [{ family: "Ruiz", given: "Ana" }, { family: "Gil", given: "Luis" }], title: tt("La página como unidad de medida en la producción audiovisual"), container: "Revista de Estudios Fílmicos", volume: "12", issue: "3", pages: "45-67", year: "2019" },
      { id: "src-web", type: "web", authors: [{ family: "Navarro", given: "Elena" }], title: tt("Cómo se calcula el desglose de un guion"), container: "Cuaderno de producción", year: "2024", url: "https://ejemplo.org/desglose" },
    ],
    content: `<p data-style="title">El guion como documento técnico</p>
<p data-style="subtitle">Trabajo de la asignatura Escritura Audiovisual · Curso 2026-2027</p>
<p><strong>Autora:</strong> Nombre Apellido · <strong>Tutor:</strong> Nombre Apellido</p>
<h2>Resumen</h2>
<p>Este trabajo analiza el guion de cine como documento técnico que organiza el rodaje. Se revisa la relación entre la extensión en páginas y la duración en pantalla, y el uso del guion en el desglose y el plan de rodaje.</p>
<h2>1. Introducción</h2>
<p>La regla de que una página de guion equivale a un minuto de película está muy extendida <span data-citation="src-field">(Field, 1995)</span>. Estudios recientes matizan esta equivalencia según el género y el ritmo <span data-citation="src-ruiz" data-locator="50">(Ruiz y Gil, 2019, p. 50)</span>.</p>
<h2>2. Medida de la duración</h2>
<p>Si <span data-math="inline" data-latex="p">p</span> es el número de páginas y <span data-math="inline" data-latex="k">k</span> un factor de ritmo propio del proyecto, la duración estimada en minutos es:</p>
<div data-math="block" data-latex="d = k \\cdot p, \\qquad 0{,}8 \\le k \\le 1{,}2" data-numbered="true"></div>
<p>El factor se calibra con las primeras jornadas de rodaje <span data-citation="src-web">(Navarro, 2024)</span>.</p>
<h2>3. Conclusiones</h2>
<p>El guion sigue siendo la referencia común de todos los departamentos, y su formato estándar es lo que permite medir, desglosar y planificar.</p>
<div data-bibliography="true"></div>`,
  },
  {
    id: "combinar",
    name: tt("Carta para combinar"),
    description: tt("Carta con campos de combinación y una lista de ejemplo: una carta por destinatario."),
    title: tt("Invitación al preestreno"),
    merge: {
      name: "invitados.csv",
      fields: ["Nombre", "Apellidos", "Empresa", "Ciudad", "Tratamiento"],
      rows: [
        { Nombre: "Laura", Apellidos: "Méndez Ruiz", Empresa: "Talleres Norte", Ciudad: "Bilbao", Tratamiento: "Estimada" },
        { Nombre: "Jorge", Apellidos: "Salas Pinto", Empresa: "Cines Vértice", Ciudad: "Valencia", Tratamiento: "Estimado" },
        { Nombre: "Marta", Apellidos: "Iglesias", Empresa: "Distribuidora Sur", Ciudad: "Sevilla", Tratamiento: "Estimada" },
      ],
    },
    content: `<p style="text-align: right">Madrid, 9 de diciembre de 2026</p>
<p><span data-merge-field="Nombre">«Nombre»</span> <span data-merge-field="Apellidos">«Apellidos»</span><br/><span data-merge-field="Empresa">«Empresa»</span><br/><span data-merge-field="Ciudad">«Ciudad»</span></p>
<p><strong><span data-merge-field="Tratamiento">«Tratamiento»</span> <span data-merge-field="Nombre">«Nombre»</span>:</strong></p>
<p>Nos complace invitarle al preestreno de <em>La última luz</em>, que tendrá lugar el próximo 18 de enero a las 20:00 en el Cine Doré de Madrid.</p>
<p>Le agradeceremos que confirme su asistencia antes del 10 de enero. Si viaja desde <span data-merge-field="Ciudad">«Ciudad»</span>, nuestro equipo le ayudará con el alojamiento.</p>
<p>Un cordial saludo,</p>
<p><strong>Elena Navarro</strong><br/>Producción</p>`,
  },
];

/* ---------- Plantillas del usuario ---------- */

const USER_TEMPLATES_KEY = "atelier:folio:templates";

export async function loadUserTemplates(): Promise<DocumentTemplate[]> {
  const list = (await idbGet(USER_TEMPLATES_KEY)) as DocumentTemplate[] | undefined;
  return Array.isArray(list) ? list.map((t) => ({ ...t, user: true })) : [];
}

export async function saveUserTemplates(list: DocumentTemplate[]) {
  await idbSet(USER_TEMPLATES_KEY, list.map((t) => ({ ...t, user: true })));
}

/** Plantilla a partir de un documento: guarda texto, página, estilos, fuentes y datos de combinación. */
export function templateFromDocument(doc: FolioDocument, name: string, description = ""): DocumentTemplate {
  return {
    id: newId("tpl"), name, description: description || tt("Plantilla propia"), title: doc.title, content: doc.content, user: true,
    pageSettings: structuredClone(doc.pageSettings),
    ...(doc.styles ? { styles: structuredClone(doc.styles) } : {}),
    ...(doc.sources?.length ? { sources: structuredClone(doc.sources) } : {}),
    ...(doc.citeStyle ? { citeStyle: doc.citeStyle } : {}),
    ...(doc.merge ? { merge: structuredClone(doc.merge) } : {}),
  };
}

const LEGACY_DOCS_KEY = "folio.documents.v1";
const ACTIVE_KEY = "folio.activeDocId.v1";
const MIGRATED_KEY = "atelier:folio:migrated";

/** Documentos de Folio en el almacén común de la suite (IndexedDB). */
export const folioStore = docStore<FolioDocument>("folio");

export function generateDocId(): string {
  return newId("folio");
}

export function createDocumentFromTemplate(template?: DocumentTemplate): FolioDocument {
  const now = new Date().toISOString();
  return {
    id: generateDocId(),
    title: template ? template.title : tt("Documento sin título"),
    content: template ? template.content : "<p></p>",
    pageSettings: { ...DEFAULT_PAGE_SETTINGS, ...(template?.pageSettings ?? {}) },
    ...(template?.styles ? { styles: structuredClone(template.styles) } : {}),
    ...(template?.sources ? { sources: structuredClone(template.sources) } : {}),
    ...(template?.citeStyle ? { citeStyle: template.citeStyle } : {}),
    ...(template?.merge ? { merge: structuredClone(template.merge) } : {}),
    createdAt: now,
    updatedAt: now,
  };
}

/** Entrada del registro común (biblioteca, recientes y búsqueda de la suite). */
export function folioEntry(doc: FolioDocument) {
  const words = stripHtmlToText(doc.content);
  return {
    title: doc.title,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    preview: words.slice(0, 300),
    meta: PAGE_DIMENSIONS_PX[doc.pageSettings.size].label.split(" ")[0],
  };
}

/** Lee los documentos que versiones anteriores guardaban en localStorage. Lanza si están dañados. */
export function readLegacyDocuments(): FolioDocument[] {
  if (typeof window === "undefined") return [];
  const raw = window.localStorage.getItem(LEGACY_DOCS_KEY);
  if (!raw) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { parsed = null; }
  if (!Array.isArray(parsed) || !parsed.every(isStoredDocument)) {
    throw new Error(tt("Los documentos guardados por una versión anterior no se pudieron leer. No se han sobrescrito. Exporta una copia de seguridad antes de borrar el almacenamiento del navegador."));
  }
  return parsed as FolioDocument[];
}

/**
 * Carga los documentos. La primera vez pasa al almacén común los de localStorage (sin
 * borrarlos) o crea la propuesta de ejemplo.
 */
export async function loadFolioDocuments(): Promise<{ docs: FolioDocument[]; activeId: string | null }> {
  if (!(await idbGet(MIGRATED_KEY))) {
    const legacy = readLegacyDocuments();
    const existing = await folioStore.list();
    const docs = legacy.length ? legacy : existing.length ? [] : [createDocumentFromTemplate(DOCUMENT_TEMPLATES[0])];
    for (const d of docs) if (!(await folioStore.exists(d.id))) await folioStore.put(d, folioEntry(d));
    await idbSet(MIGRATED_KEY, new Date().toISOString());
  }
  const entries = await folioStore.list();
  const docs = (await Promise.all(entries.map((e) => folioStore.get(e.id)))).filter(isStoredDocument);
  const savedActive = typeof window !== "undefined" ? window.localStorage.getItem(ACTIVE_KEY) : null;
  const activeExists = savedActive && docs.some((d) => d.id === savedActive);
  return { docs, activeId: activeExists ? savedActive : (docs[0]?.id ?? null) };
}

function isStoredDocument(value: unknown): value is FolioDocument {
  if (!value || typeof value !== "object") return false;
  const d = value as Record<string, unknown>;
  const settings = d["pageSettings"] as Record<string, unknown> | undefined;
  return typeof d["id"] === "string" && typeof d["title"] === "string" && typeof d["content"] === "string" && typeof d["createdAt"] === "string" && typeof d["updatedAt"] === "string" && !!settings && ["a4", "letter"].includes(String(settings["size"])) && ["portrait", "landscape"].includes(String(settings["orientation"])) && ["normal", "narrow", "wide"].includes(String(settings["margins"]));
}
export const isFolioDocument = isStoredDocument;

/**
 * Guarda solo lo que cambió desde el último guardado (`saved`) y borra lo eliminado.
 * Devuelve el nuevo mapa de lo guardado.
 */
export async function saveFolioDocuments(
  docs: FolioDocument[],
  activeId: string | null,
  saved: Map<string, FolioDocument>,
): Promise<{ ok: true; saved: Map<string, FolioDocument> } | { ok: false; error: string; saved: Map<string, FolioDocument> }> {
  const next = new Map(saved);
  try {
    for (const d of docs) {
      if (saved.get(d.id) === d) continue;
      await folioStore.put(d, folioEntry(d));
      next.set(d.id, d);
    }
    for (const id of saved.keys()) {
      if (!docs.some((d) => d.id === id)) { await folioStore.remove(id); next.delete(id); }
    }
    if (typeof window !== "undefined") {
      if (activeId) window.localStorage.setItem(ACTIVE_KEY, activeId);
      else window.localStorage.removeItem(ACTIVE_KEY);
    }
    return { ok: true, saved: next };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "No se pudo guardar en este dispositivo.", saved: next };
  }
}

export function stripHtmlToText(html: string): string {
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return (doc.body.textContent ?? "").replace(/\s+/g, " ").trim();
  }
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}