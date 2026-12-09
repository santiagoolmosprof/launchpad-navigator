/**
 * Miniaturas de plantilla de Gremio (56 × 56): pequeñas composiciones Bauhaus en la paleta de
 * la app, copiadas de las bibliotecas de Lope, Pardo y Gaudí. Cada formato tiene su figura:
 * el arco del teatro, las ondas del audio, el sobre de la carta, la retícula de iconos…
 */
import { useId } from "react";
import { PALETTES, type PaletteId, type Tones } from "./palette";

type Art = (t: Tones, id: string) => React.ReactNode;
const PAPER = "#F6F1EA";

/** Renglones blancos sobre una hoja de color. */
const lines = (x: number, y: number, ws: number[], gap = 5, h = 2.2) =>
  ws.map((w, i) => <rect key={i} x={x} y={y + i * gap} width={w} height={h} rx="0.6" fill="#fff" />);

const ARTS: Partial<Record<PaletteId, Record<string, Art>>> = {
  guion: {
    film: (t) => <>
      <circle cx="56" cy="56" r="54" fill={t.medium} />
      <circle cx="56" cy="56" r="27" fill={t.main} />
    </>,
    "tv-hour": (t, id) => <>
      <rect y="28" width="56" height="9" fill={t.medium} />
      <circle cx="28" cy="0" r="27" fill={t.main} clipPath={`url(#${id}h)`} />
      <circle cx="28" cy="59" r="29" fill={t.main} />
      <defs><clipPath id={`${id}h`}><rect width="56" height="28" /></clipPath></defs>
    </>,
    multicam: (t, id) => <>
      <rect x="28" y="28" width="28" height="28" fill={t.medium} />
      <circle cx="0" cy="0" r="28" fill={t.main} />
      <circle cx="56" cy="0" r="28" fill={t.main} />
      <circle cx="28" cy="56" r="28" fill={t.main} clipPath={`url(#${id}b)`} />
      <rect x="27.6" width="0.8" height="56" fill={t.sel} opacity="0.35" />
      <defs><clipPath id={`${id}b`}><rect y="28" width="56" height="28" /></clipPath></defs>
    </>,
    theatre: (t) => <>
      <path d="M2 56V28a26 26 0 0 1 52 0v28z" fill={t.main} />
      <path d="M12 56V28a16 16 0 0 1 32 0v28z" fill={t.medium} />
    </>,
    audio: (t) => <>
      {[[9, 20], [18.5, 36], [28, 46], [37.5, 34], [47, 20]].map(([x, h]) => <rect key={x} x={x - 2.5} y={28 - h / 2} width="5" height={h} rx="2.5" fill={t.main} />)}
    </>,
    comic: (t) => <>
      <rect width="26" height="27" fill={t.main} />
      <rect x="29" width="27" height="27" fill={t.medium} />
      <circle cx="42.5" cy="13" r="7.5" fill={t.sel} />
      <rect y="30" width="56" height="26" fill={t.main} />
    </>,
    sample: (t) => <>
      <circle cx="28" cy="28" r="26" fill={t.medium} />
      <circle cx="28" cy="28" r="17" fill={t.main} />
      <circle cx="28" cy="28" r="8.5" fill={t.sel} />
    </>,
  },
  folio: {
    propuesta: (t) => <>
      <rect width="28" height="56" fill={t.main} />
      {lines(6, 12, [15, 10], 7, 3)}
      <path d="M28 0h28v28A28 28 0 0 1 28 0z" fill={t.light} />
      <path d="M28 56A28 28 0 0 1 56 28v28z" fill={t.medium} />
    </>,
    carta: (t) => <>
      <rect x="8" y="8" width="40" height="40" fill={t.light} />
      <path d="M8 8h40L28 28z" fill={t.dark} />
      <path d="M8 48h40L28 28z" fill={t.main} />
    </>,
    acta: (t) => <>
      {[12, 28, 44].map((y) => <g key={y}>
        <circle cx="11" cy={y} r="5" fill={t.main} />
        <rect x="21" y={y - 3.5} width="27" height="3.2" fill={t.medium} />
        <rect x="21" y={y + 1.6} width="18" height="2.4" fill={t.light} />
      </g>)}
    </>,
    academico: (t, id) => <>
      <rect x="6" y="8" width="22" height="40" fill={t.main} />
      {lines(10, 17, [9, 9, 7], 5.5)}
      <rect x="28" y="8" width="22" height="40" fill={t.light} />
      <circle cx="50" cy="8" r="21" fill={t.dark} clipPath={`url(#${id}p)`} />
      {lines(33, 37, [10, 7], 5)}
      <defs><clipPath id={`${id}p`}><rect x="28" y="8" width="22" height="40" /></clipPath></defs>
    </>,
    combinar: (t) => <>
      <rect x="7" y="7" width="26" height="36" fill={t.light} />
      <rect x="15" y="12" width="26" height="36" fill={t.medium} />
      <rect x="23" y="17" width="26" height="37" fill={t.main} />
      {lines(29, 26, [14, 14, 10], 6)}
    </>,
  },
  vector: {
    illustration: (t) => <>
      <circle cx="56" cy="56" r="54" fill={t.medium} />
      <circle cx="40" cy="22" r="14" fill={t.main} />
      <path d="M8 45h40L28 10z" fill={t.dark} />
    </>,
    poster: (t) => <>
      <rect x="10" y="4" width="36" height="52" fill={PAPER} />
      <circle cx="28" cy="21" r="13" fill={t.main} />
      <rect x="15" y="40" width="26" height="4" fill={t.dark} />
      <rect x="17" y="47" width="16" height="2.5" fill={t.medium} />
    </>,
    identity: (t, id) => <>
      <circle cx="28" cy="0" r="28" fill={t.main} clipPath={`url(#${id}l)`} />
      <circle cx="28" cy="0" r="28" fill={t.dark} clipPath={`url(#${id}r)`} />
      <circle cx="28" cy="56" r="28" fill={t.medium} clipPath={`url(#${id}q)`} />
      <circle cx="42" cy="42" r="14" fill={t.main} />
      <defs>
        <clipPath id={`${id}l`}><rect width="28" height="28" /></clipPath>
        <clipPath id={`${id}r`}><rect x="28" width="28" height="28" /></clipPath>
        <clipPath id={`${id}q`}><rect y="28" width="28" height="28" /></clipPath>
      </defs>
    </>,
    icons: (t) => <>
      {[11, 28, 45].map((y) => <g key={y}>
        <circle cx="11" cy={y} r="6.5" fill={t.main} />
        <rect x="21.5" y={y - 6.5} width="13" height="13" fill={t.dark} />
        <path d={`M38 ${y - 6.5}a12 12 0 0 1 12 12v1H38z`} fill={t.medium} />
      </g>)}
    </>,
    social: (t) => <>
      <rect x="6" y="6" width="26" height="26" fill={t.main} />
      <circle cx="19" cy="19" r="9" fill={t.light} />
      <rect x="6" y="35" width="26" height="15" fill={t.medium} />
      <rect x="35" y="6" width="15" height="44" fill={t.dark} />
    </>,
    ui: (t) => <>
      <rect x="5" y="10" width="46" height="30" rx="2" fill={t.dark} />
      <rect x="8" y="13" width="40" height="24" fill={PAPER} />
      <rect x="10" y="15" width="13" height="20" fill={t.medium} />
      <rect x="25" y="15" width="21" height="9" fill={t.main} />
      <rect x="25" y="26" width="21" height="9" fill={t.light} />
      <rect x="25" y="40" width="6" height="5" fill={t.dark} />
      <rect x="19" y="44" width="18" height="2.5" fill={t.dark} />
    </>,
    sample: (t, id) => <>
      <rect x="9" y="4" width="38" height="52" fill={PAPER} />
      <circle cx="28" cy="24" r="13" fill={t.main} clipPath={`url(#${id}s)`} />
      {[[26.5, 2.2], [30, 2], [33.4, 1.8]].map(([y, h]) => <rect key={y} x="15" y={y} width="26" height={h} fill={t.main} clipPath={`url(#${id}c)`} />)}
      <text x="28" y="49" textAnchor="middle" fontSize="7" fontFamily="Inter, sans-serif" fontWeight="500" fill={t.dark}>Vector</text>
      <defs>
        <clipPath id={`${id}s`}><rect width="56" height="25" /></clipPath>
        <clipPath id={`${id}c`}><circle cx="28" cy="24" r="13" /></clipPath>
      </defs>
    </>,
  },
};

const fallback: Art = (t) => <>
  <rect x="12" y="6" width="32" height="44" fill="#fff" />
  {[16, 22, 28, 34].map((y, i) => <rect key={y} x="17" y={y} width={i % 2 ? 14 : 22} height="2.2" fill={t.light} />)}
  <path d="M44 50V36a14 14 0 0 0-14 14z" fill={t.main} />
</>;

/**
 * `cover`: portada ancha de la tarjeta de plantilla. La miniatura va como una hoja centrada, con
 * una sombra dura y dos cuartos de círculo en los bordes, el mismo lenguaje que los bloques de app.
 */
export function TemplateArt({ app, id, className, cover = false }: { app: PaletteId; id: string; className?: string; cover?: boolean }) {
  const uid = useId().replace(/:/g, "");
  const tones = PALETTES[app];
  const art = ARTS[app]?.[id] ?? fallback;
  if (!cover) {
    return (
      <svg aria-hidden="true" viewBox="0 0 56 56" className={className}>
        <rect width="56" height="56" fill={tones.sel} />
        {art(tones, uid)}
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="-42 -6 140 68" preserveAspectRatio="xMidYMid slice" className={className}>
      <rect x="-42" y="-6" width="140" height="68" fill={tones.sel} />
      <circle cx="-42" cy="62" r="36" fill={tones.light} opacity="0.32" />
      <circle cx="-42" cy="62" r="18" fill={tones.light} opacity="0.4" />
      <circle cx="98" cy="-6" r="28" fill={tones.light} opacity="0.32" />
      <g transform="translate(6.16 6.16) scale(0.78)"><g className="gr-template-sheet">
        <rect x="2.5" y="2.5" width="56" height="56" rx="2" fill={tones.dark} opacity="0.16" />
        <rect width="56" height="56" rx="2" fill="#FFFDF9" />
        <g clipPath={`url(#${uid}sq)`}>{art(tones, uid)}</g>
      </g></g>
      <defs><clipPath id={`${uid}sq`}><rect width="56" height="56" rx="2" /></clipPath></defs>
    </svg>
  );
}
