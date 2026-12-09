/**
 * Iconos propios de las apps de Gremio: figuras macizas y geométricas, con recortes,
 * pensadas para ir en blanco sobre el color de cada app (o en su color sobre marfil).
 */
import type { SuiteAppId } from "../apps";

const GLYPHS: Record<SuiteAppId, React.ReactNode> = {
  // Gaudí: plumilla vectorial.
  vector: <path fillRule="evenodd" d="M20.6 2.4 9.2 5.6 3.3 18.9l1.2 1.2 6.1-6.1a2.2 2.2 0 1 1 1.4 1.4l-6.1 6.1 1.2 1.2 13.3-5.9 3.2-11.4zM2.4 21.6l.9-2.7 1.8 1.8z" />,
  // Pardo: hoja con esquina doblada y renglones.
  folio: <path fillRule="evenodd" d="M5 2h9.5L20 7.5V22H5zM14 3.5V8h4.5zM8 11v1.8h9V11zm0 3.6v1.8h9v-1.8zm0 3.6V20h6v-1.8z" />,
  // Lope: claqueta con botón de reproducir.
  guion: <path fillRule="evenodd" d="M3.2 4.6 19.6 2l.5 3.1L3.7 7.7zM6 4.5l2.2 2.7 2-.3-2.2-2.7zm4.5-.7 2.2 2.7 2-.3-2.2-2.7zm4.5-.7 2.2 2.7 1.6-.3-2.2-2.7zM3 9h18v12H3zm7 3.2v5.6l5-2.8z" />,
  // Mallo: tablero de cuatro módulos, uno con cuarto de círculo.
  mesa: <path d="M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8a8 8 0 0 1-8 8z" />,
  // Cajal: rejilla de hoja de cálculo.
  hojas: <path fillRule="evenodd" d="M3 3h18v18H3zm2 5v4h4V8zm6 0v4h8V8zm-6 6v5h4v-5zm6 0v5h8v-5z" />,
  // Clara: pizarra de presentación con gráfico.
  diapositivas: <path fillRule="evenodd" d="M2 3h20v2h-1v11H3V5H2zm5 9v2h2v-2zm4-3v5h2V9zm4-3v8h2V6zM11 17h2v2.2l3.2 2-1 1.6-3.2-2-3.2 2-1-1.6 3.2-2z" />,
  // Goya: marco con sol y montañas.
  foto: <path fillRule="evenodd" d="M2 4h20v16H2zm14.5 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM4 18h16l-5-6-3.5 4-2.5-2.5z" />,
};

export function AppGlyph({ app, size = 24, className, color = "currentColor" }: { app: SuiteAppId; size?: number; className?: string; color?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={color} className={className}>
      {GLYPHS[app]}
    </svg>
  );
}

/** Logotipo en minúsculas con punto final, como «gremio.» o «lope.». */
export function Wordmark({ text, className, style }: { text: string; className?: string; style?: React.CSSProperties }) {
  return <span className={`gr-wordmark ${className ?? ""}`} style={style}>{text.toLocaleLowerCase("es")}<span className="gr-dot">.</span></span>;
}

/** Símbolo de Gremio (el del icono de la app): módulos con círculo, semicírculo y cuartos. */
export function GremioMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 512 512" className={className}>
      <rect width="512" height="512" rx="112" fill="#C46F45" />
      <circle cx="176" cy="176" r="80" fill="#F5F2EB" />
      <path d="M256 256V96A160 160 0 0 1 416 256Z" fill="#352F2B" />
      <path d="M96 256H256A80 80 0 0 1 96 256Z" fill="#E9B98F" />
      <rect x="256" y="256" width="160" height="160" fill="#F5F2EB" />
      <path d="M256 416V256A160 160 0 0 1 416 416Z" fill="#352F2B" />
    </svg>
  );
}
