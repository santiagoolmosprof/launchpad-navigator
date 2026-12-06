export type Mat = [number, number, number, number, number, number];

export type Stop = { offset: number; color: string; opacity: number };
/** `ref`: color global enlazado (al editarlo cambian todos los objetos que lo usan). */
/** cmyk: valores definidos por el usuario en CMYK (0..1), que el PDF en CMYK escribe tal cual. */
export type SolidPaint = { type: "solid"; color: string; ref?: string; cmyk?: [number, number, number, number] };
export type GlobalColor = { id: string; name: string; color: string };
export type LinearPaint = { type: "linear"; stops: Stop[]; x1: number; y1: number; x2: number; y2: number };
export type RadialPaint = { type: "radial"; stops: Stop[]; cx: number; cy: number; r: number };
/** Degradado angular (cónico): centro en fracciones de la caja y ángulo inicial en grados. */
export type ConicPaint = { type: "conic"; stops: Stop[]; cx: number; cy: number; angle: number };
/** Degradado libre: puntos de color repartidos por la forma (fracciones de la caja), mezclados suavemente. */
export type FreePt = { x: number; y: number; color: string };
export type FreePaint = { type: "free"; points: FreePt[] };
export type PatternKind = "dots" | "stripes" | "grid" | "checker" | "waves" | "symbol";
/** Relleno de patrón: un motivo que se repite (`size` en pt; con símbolo, escala en %). */
export type PatternPaint = { type: "pattern"; kind: PatternKind; color: string; bg?: string; size: number; angle: number; ref?: string };
export type Paint = { type: "none" } | SolidPaint | LinearPaint | RadialPaint | ConicPaint | FreePaint | PatternPaint;
/** Color representativo de una pintura (muestras, puntas de flecha, cuentagotas). */
export const paintColor = (p: Paint): string =>
  p.type === "solid" || p.type === "pattern" ? p.color : p.type === "none" ? "#000000" : p.type === "free" ? p.points[0]?.color ?? "#000000" : p.stops[0]?.color ?? "#000000";

export type Cap = "butt" | "round" | "square";
export type Join = "miter" | "round" | "bevel";

export type Arrow = "none" | "arrow" | "triangle" | "circle" | "square" | "bar";
export type Style = {
  fill: Paint;
  stroke: Paint;
  strokeWidth: number;
  cap: Cap;
  join: Join;
  dash: number[];
  /** Puntas en el inicio y el final de los trazados abiertos. */
  startArrow?: Arrow;
  endArrow?: Arrow;
};

/** Anchor with handles relative to the anchor. */
export type Pt = { x: number; y: number; hix: number; hiy: number; hox: number; hoy: number; smooth?: boolean };
export type SubPath = { closed: boolean; pts: Pt[] };

export type Blend =
  | "normal" | "multiply" | "screen" | "overlay" | "darken" | "lighten" | "color-dodge" | "color-burn"
  | "hard-light" | "soft-light" | "difference" | "exclusion" | "hue" | "saturation" | "color" | "luminosity";
export type Shadow = { x: number; y: number; blur: number; color: string; opacity: number };
/** Efectos no destructivos: se dibujan con filtros SVG y no cambian la geometría. */
export type Noise = { amount: number; size: number };
/** Cristal: desenfoca (y opcionalmente distorsiona) lo que hay debajo dentro de la forma. */
export type Glass = { blur: number; tint: number; distort: number };
/** Textura de pincel: bordes irregulares (rough, pt de desplazamiento), poros que dejan ver el fondo (grain, 0..1) y tamaño del grano (size, pt). */
export type Texture = { rough: number; grain: number; size: number; seed?: number };
export type Effects = { shadow?: Shadow; blur?: number; noise?: Noise; glass?: Glass; texture?: Texture };

type Base = { id: string; name: string; visible: boolean; locked: boolean; m: Mat; opacity: number; blend?: Blend; fx?: Effects };

/** `smooth` (0–1): suavizado de esquinas continuo, tipo «squircle». */
export type RectNode = Base & { type: "rect"; w: number; h: number; rx: number; smooth?: number; style: Style };
export type EllipseNode = Base & { type: "ellipse"; w: number; h: number; style: Style };
export type PolygonNode = Base & { type: "polygon"; w: number; h: number; sides: number; style: Style };
export type StarNode = Base & { type: "star"; w: number; h: number; points: number; inner: number; style: Style };
/** `widths`: perfil de anchura del trazo (multiplicadores del grosor a lo largo del trazado). */
export type PathNode = Base & { type: "path"; subs: SubPath[]; fillRule: "nonzero" | "evenodd"; style: Style; widths?: { t: number; w: number }[] };
export type TextAlign = "left" | "center" | "right";
export type TextNode = Base & {
  type: "text";
  text: string;
  font: string;
  size: number;
  weight: number;
  italic: boolean;
  lineHeight: number;
  tracking: number;
  align: TextAlign;
  style: Style;
  decoration?: "underline" | "line-through";
  /** Mayúsculas (cambia el texto mostrado) o versalitas. */
  caps?: "all" | "small";
  /** Números de estilo antiguo (OpenType onum). */
  oldstyle?: boolean;
  /** Ligaduras desactivadas (OpenType liga). */
  noLigatures?: boolean;
  /** Párrafo: espacio extra tras cada párrafo (pt) y sangría de la primera línea (pt). */
  paraSpace?: number;
  indent?: number;
  /** Columnas (solo en cajas de texto) y separación entre ellas. */
  columns?: number;
  gutter?: number;
  /** Caja de texto: anchura en la que se ajustan las líneas (texto de área). */
  box?: number;
  /** Texto en trazado: el texto sigue estos subtrazados (coordenadas locales); `offset` en %. */
  onPath?: { subs: SubPath[]; offset: number };
};
export type ImageNode = Base & { type: "image"; href: string; w: number; h: number };
/** `clip`: el objeto superior recorta al resto. `omask`: el objeto superior es una máscara de opacidad (luminancia). */
export type GroupNode = Base & { type: "group"; children: Node[]; clip: boolean; omask?: boolean };
/** Instancia de un símbolo: dibuja el contenido de `doc.symbols[ref]` con su propia transformación. */
export type SymbolOverrides = { fill?: Paint; stroke?: Paint; texts?: Record<string, string> };
/** `variant`: variante del símbolo que se dibuja; `overrides`: cambios propios de esta copia sin romper el enlace. */
export type SymbolNode = Base & { type: "symbol"; ref: string; variant?: string; overrides?: SymbolOverrides };
export type SymbolVariant = { id: string; name: string; children: Node[] };
export type SymbolDef = { id: string; name: string; children: Node[]; variants?: SymbolVariant[] };

export type ShapeNode = RectNode | EllipseNode | PolygonNode | StarNode;
export type StyledNode = ShapeNode | PathNode | TextNode;
export type Node = ShapeNode | PathNode | TextNode | ImageNode | GroupNode | SymbolNode;

export type Layer = { id: string; name: string; visible: boolean; locked: boolean; color: string; children: Node[] };
/** Rejilla de maquetación de una mesa: columnas (y filas opcionales) con medianil y márgenes. */
export type LayoutGrid = { cols: number; rows: number; gutter: number; margin: number };
export type Artboard = { id: string; name: string; x: number; y: number; w: number; h: number; layout?: LayoutGrid };
export type Guide = { id: string; axis: "x" | "y"; pos: number };

/** Estilo guardado: apariencia reutilizable (relleno, trazo, opacidad, efectos y, si viene de un texto, tipografía). */
export type TextStyle = Pick<TextNode, "font" | "size" | "weight" | "italic" | "lineHeight" | "tracking"> & Partial<Pick<TextNode, "decoration" | "caps" | "oldstyle" | "noLigatures" | "paraSpace" | "indent" | "align">>;
export type StyleDef = { id: string; name: string; style: Style; opacity: number; blend?: Blend; fx?: Effects; text?: TextStyle };

export type Doc = {
  version: 1;
  /** Identificador estable del documento (recientes y archivo enlazado). */
  id?: string;
  name: string;
  artboards: Artboard[];
  activeArtboard: string;
  layers: Layer[];
  activeLayer: string;
  swatches: string[];
  guides: Guide[];
  symbols?: SymbolDef[];
  styles?: StyleDef[];
  globals?: GlobalColor[];
  /** Fuentes cargadas por el usuario, incrustadas en el documento (data URL). */
  fonts?: CustomFont[];
};
export type CustomFont = { family: string; data: string; file: string };

export type Rect = { x: number; y: number; w: number; h: number };

export type Tool =
  | "select"
  | "direct"
  | "hand"
  | "zoom"
  | "rect"
  | "rrect"
  | "ellipse"
  | "line"
  | "polygon"
  | "star"
  | "pen"
  | "pencil"
  | "brush"
  | "text"
  | "eyedropper"
  | "eraser"
  | "scissors"
  | "knife"
  | "shapebuilder"
  | "gradient"
  | "width"
  | "artboard";

export const isStyled = (n: Node): n is StyledNode => "style" in n;
