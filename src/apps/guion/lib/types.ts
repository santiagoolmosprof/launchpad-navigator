import type { DocComment } from "@/suite/review/comments";

export type ScriptFormat = "film" | "theatre" | "audio" | "multicam";
export type PaperSize = "letter" | "a4";

export type BlockType =
  | "sceneHeading"
  | "action"
  | "character"
  | "parenthetical"
  | "dialogue"
  | "transition"
  | "shot"
  | "centered"
  | "lyrics"
  | "section"
  | "synopsis"
  | "note"
  | "pageBreak"
  | "sound"
  | "music";

export interface ScriptBlock {
  id: string;
  type: BlockType;
  text: string;
  act?: string;
  synopsis?: string;
  color?: string;
  omitted?: boolean;
  /** Personaje que habla a la vez que el anterior (diálogo simultáneo, columna derecha). */
  dual?: boolean;
  changed?: boolean;
  revision?: string;
}

export interface IdeaCard {
  id: string;
  title: string;
  synopsis: string;
  color: string;
  act: string;
}

export interface Profile {
  bio: string;
  notes: string;
  /** Intérprete (para el reparto de la hoja de citación y el DOOD). */
  actor?: string;
  image?: string;
  voice?: string;
}

export interface RevisionRound {
  id: string;
  name: string;
  color: string;
  date: string;
  baseline: ScriptBlock[];
  originalPageCount: number;
}

export interface VersionSnapshot {
  id: string;
  name: string;
  date: string;
  /** Versión guardada automáticamente al abrir el guion. */
  auto?: boolean;
  blocks: ScriptBlock[];
}

export type BreakdownCategory =
  | "Reparto"
  | "Figuración"
  | "Atrezo"
  | "Vestuario"
  | "Maquillaje y peluquería"
  | "Vehículos"
  | "Animales"
  | "Efectos especiales"
  | "VFX"
  | "Sonido"
  | "Música"
  | "Localización"
  | "Notas";

export interface BreakdownTag {
  id: string;
  blockId: string;
  text: string;
  category: BreakdownCategory;
}

export interface Shot {
  id: string;
  sceneId: string;
  number: string;
  size: string;
  angle: string;
  movement: string;
  lens: string;
  description: string;
  duration: number;
}

export interface StoryboardPanel {
  shotId: string;
  image?: string;
  caption: string;
}

export interface ShootingDay {
  id: string;
  name: string;
  date: string;
  callTime: string;
  location: string;
  notes: string;
  sceneIds: string[];
  /** Hoja de citación: horas por personaje (citación, maquillaje y peluquería, en set). */
  calls?: Record<string, CastCall>;
  /** Hoja de citación: datos generales de la jornada. */
  info?: CallInfo;
}

export interface CastCall { call?: string; makeup?: string; set?: string; notes?: string }
export interface CallInfo { crewCall?: string; shootingCall?: string; address?: string; parking?: string; hospital?: string; weather?: string; sunrise?: string; sunset?: string; director?: string; producer?: string }

export interface AVRow {
  id: string;
  video: string;
  audio: string;
  duration: number;
}

export interface ActivityDay {
  date: string;
  pages: number;
}

export interface ScreenplayDocument {
  id: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  title: string;
  author: string;
  format: ScriptFormat;
  /** Tamaño de papel (Letter por defecto). */
  paper?: PaperSize;
  blocks: ScriptBlock[];
  ideas: IdeaCard[];
  characters: Record<string, Profile>;
  locations: Record<string, Profile>;
  revisions: RevisionRound[];
  activeRevisionId: string;
  pagesLocked: boolean;
  sceneNumbersLocked: boolean;
  lockedPageBaseline?: ScriptBlock[];
  lockedSceneBaseline?: ScriptBlock[];
  history: VersionSnapshot[];
  /** Comentarios anclados al texto (panel de revisión común de la suite). */
  comments?: DocComment[];
  breakdown: BreakdownTag[];
  shots: Shot[];
  storyboards: Record<string, StoryboardPanel>;
  days: ShootingDay[];
  avRows: AVRow[];
  dailyGoal: number;
  activity: ActivityDay[];
  /** Guion compartido para escribir a la vez (sala de colaboración). */
  collab?: { room: string; server?: string; host?: boolean };
}

export interface Scene {
  id: string;
  heading: ScriptBlock;
  blocks: ScriptBlock[];
  index: number;
  number: string;
  act: string;
  synopsis: string;
  color: string;
  page: number;
  pageLabel: string;
  duration: string;
  eighths: number;
  intExt: "INT" | "EXT" | "INT/EXT";
  dayNight: string;
  location: string;
  /** Decorado dentro de la localización («FARO - CUARTO DE LAS MÁQUINAS - DÍA» → «CUARTO DE LAS MÁQUINAS»). */
  set: string;
  characters: string[];
}
