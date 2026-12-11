/**
 * Ilustraciones de plantilla de Gremio (56 × 56): tres o cuatro figuras planas en los tonos de
 * la app, sin el color principal de fondo (la tarjeta ya lo lleva). Cada formato tiene su forma:
 * un objetivo para el cine, el arco del teatro, un sobre para la carta, un móvil para redes…
 */
import { useId } from "react";
import { PALETTES, type PaletteId, type Tones } from "./palette";

type Art = (t: Tones, id: string) => React.ReactNode;
const CREAM = "#FBF6EE";

const ARTS: Partial<Record<PaletteId, Record<string, Art>>> = {
  guion: {
    film: (t) => <><rect width="56" height="56" fill={t.medium} /><circle cx="28" cy="28" r="19" fill={t.dark} /><circle cx="28" cy="28" r="8" fill={CREAM} /></>,
    "tv-hour": (t) => <><rect width="56" height="56" fill={t.sel} /><rect x="8" y="11" width="40" height="28" rx="2" fill={t.main} /><path d="M17 39a11 11 0 0 1 22 0z" fill={CREAM} /><rect x="20" y="43" width="16" height="3" rx="1.5" fill={t.dark} /></>,
    multicam: (t) => <><rect width="56" height="56" fill={t.dark} /><circle cx="12" cy="28" r="7" fill={CREAM} /><circle cx="28" cy="28" r="7" fill={t.light} /><circle cx="44" cy="28" r="7" fill={t.medium} /></>,
    theatre: (t) => <><rect width="56" height="56" fill={t.dark} /><path d="M8 56V28a20 20 0 0 1 40 0v28z" fill={t.light} /><path d="M17 56V29a11 11 0 0 1 22 0v27z" fill={t.main} /></>,
    audio: (t) => <><rect width="56" height="56" fill={t.sel} />{[[12, 14], [20, 26], [28, 36], [36, 26], [44, 14]].map(([x, h]) => <rect key={x} x={x - 2.5} y={28 - h / 2} width="5" height={h} rx="2.5" fill={x === 28 ? t.dark : t.main} />)}</>,
    comic: (t) => <><rect width="56" height="56" fill={t.light} /><rect x="6" y="6" width="20" height="20" fill={t.dark} /><rect x="30" y="6" width="20" height="20" fill={t.main} /><rect x="6" y="30" width="44" height="20" fill={t.main} /><circle cx="40" cy="16" r="5" fill={CREAM} /></>,
    sample: (t) => <><rect width="56" height="56" fill={t.dark} /><path d="M28 16L56 6v20z" fill={t.light} opacity="0.6" /><path d="M22 50l3-34h6l3 34z" fill={CREAM} /><path d="M24 16a4 4 0 0 1 8 0z" fill={t.main} /></>,
  },
  folio: {
    propuesta: (t, id) => <><rect width="56" height="56" fill={t.sel} /><rect x="12" y="8" width="32" height="40" rx="1.5" fill={t.main} /><circle cx="44" cy="48" r="14" fill={t.dark} clipPath={`url(#${id}p)`} /><rect x="17" y="15" width="16" height="2.5" rx="1.2" fill={CREAM} /><defs><clipPath id={`${id}p`}><rect x="12" y="8" width="32" height="40" rx="1.5" /></clipPath></defs></>,
    carta: (t) => <><rect width="56" height="56" fill={t.light} /><rect x="8" y="14" width="40" height="28" rx="1.5" fill={CREAM} /><path d="M8 14h40L28 31z" fill={t.main} /></>,
    acta: (t) => <><rect width="56" height="56" fill={t.sel} />{[16, 28, 40].map((y) => <g key={y}><circle cx="15" cy={y} r="4" fill={t.dark} /><rect x="24" y={y - 1.5} width="20" height="3" rx="1.5" fill={t.medium} /></g>)}</>,
    academico: (t) => <><rect width="56" height="56" fill={t.sel} /><path d="M12 26a16 16 0 0 1 32 0z" fill={t.light} /><rect x="9" y="28" width="19" height="20" fill={t.main} /><rect x="28" y="28" width="19" height="20" fill={t.dark} /></>,
    combinar: (t) => <><rect width="56" height="56" fill={t.light} /><rect x="8" y="8" width="24" height="30" rx="1.5" fill={t.sel} /><rect x="16" y="13" width="24" height="30" rx="1.5" fill={t.medium} /><rect x="24" y="18" width="24" height="30" rx="1.5" fill={t.dark} /></>,
  },
  hojas: {
    blank: (t) => <><rect width="56" height="56" fill={t.light} />{[[10, 10], [29, 10], [10, 29], [29, 29]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width="17" height="17" fill={x === 10 && y === 10 ? t.dark : CREAM} />)}</>,
    presupuesto: (t) => <><rect width="56" height="56" fill={t.sel} /><rect x="9" y="26" width="10" height="20" fill={t.medium} /><rect x="23" y="14" width="10" height="32" fill={t.dark} /><rect x="37" y="32" width="10" height="14" fill={t.main} /></>,
    factura: (t) => <><rect width="56" height="56" fill={t.light} /><path d="M14 6h28v44l-4.7-3-4.6 3-4.7-3-4.6 3-4.7-3L14 50z" fill={CREAM} /><rect x="19" y="14" width="18" height="3" rx="1.5" fill={t.dark} /><rect x="19" y="32" width="18" height="6" fill={t.main} /></>,
    produccion: (t) => <><rect width="56" height="56" fill={t.dark} /><rect x="10" y="24" width="36" height="22" fill={CREAM} /><path d="M10 15l34-7 2 9-34 7z" fill={t.light} /></>,
    inventario: (t) => <><rect width="56" height="56" fill={t.sel} /><rect x="9" y="29" width="18" height="18" fill={t.main} /><rect x="29" y="29" width="18" height="18" fill={t.dark} /><rect x="19" y="10" width="18" height="18" fill={t.medium} /></>,
    proyecto: (t) => <><rect width="56" height="56" fill={t.light} /><rect x="8" y="12" width="22" height="7" fill={t.dark} /><rect x="18" y="24" width="26" height="7" fill={CREAM} /><rect x="28" y="36" width="20" height="7" fill={t.dark} /></>,
    sample: (t) => <><rect width="56" height="56" fill={t.medium} /><circle cx="28" cy="28" r="17" fill={CREAM} /><path d="M28 28V11a17 17 0 0 1 17 17z" fill={t.dark} /></>,
  },
  diapositivas: {
    blank: (t, id) => <><rect width="56" height="56" fill={t.sel} /><rect x="7" y="14" width="42" height="28" rx="1.5" fill={CREAM} /><circle cx="49" cy="42" r="16" fill={t.main} clipPath={`url(#${id}b)`} /><rect x="12" y="20" width="18" height="3.5" rx="1.5" fill={t.dark} /><defs><clipPath id={`${id}b`}><rect x="7" y="14" width="42" height="28" rx="1.5" /></clipPath></defs></>,
    pitch: (t) => <><rect width="56" height="56" fill={t.light} /><rect x="9" y="32" width="10" height="14" fill={t.dark} /><rect x="23" y="24" width="10" height="22" fill={CREAM} /><path d="M37 46V18h10v28z" fill={t.dark} /><path d="M42 6l8 9H34z" fill={CREAM} /></>,
    dossier: (t) => <><rect width="56" height="56" fill={t.dark} /><rect x="8" y="22" width="40" height="24" fill={t.light} /><path d="M8 13l38-6 2 9-38 6z" fill={CREAM} /><path d="M20 46a8 8 0 0 1 16 0z" fill={t.main} /></>,
    clase: (t) => <><rect width="56" height="56" fill={t.sel} /><circle cx="17" cy="19" r="9" fill={t.main} /><rect x="30" y="10" width="17" height="17" fill={t.dark} /><path d="M28 30l11 18H17z" fill={t.medium} /></>,
    informe: (t) => <><rect width="56" height="56" fill={t.light} /><circle cx="28" cy="28" r="18" fill={CREAM} /><path d="M28 10a18 18 0 0 1 18 18H28z" fill={t.dark} /><circle cx="28" cy="28" r="7" fill={t.light} /></>,
    portfolio: (t) => <><rect width="56" height="56" fill={t.dark} /><rect x="8" y="8" width="19" height="19" fill={CREAM} /><rect x="29" y="8" width="19" height="19" fill={t.light} /><rect x="8" y="29" width="19" height="19" fill={t.medium} /><circle cx="38.5" cy="38.5" r="9.5" fill={CREAM} /></>,
    sample: (t) => <><rect width="56" height="56" fill={t.medium} /><path d="M8 48V8a40 40 0 0 1 40 40z" fill={CREAM} /><path d="M8 48V28a20 20 0 0 1 20 20z" fill={t.dark} /></>,
  },
  foto: {
    blank: (t) => <><rect width="56" height="56" fill={t.sel} /><rect x="9" y="12" width="38" height="32" fill={CREAM} /><circle cx="47" cy="44" r="12" fill={t.main} /></>,
    a4: (t) => <><rect width="56" height="56" fill={t.light} /><rect x="15" y="6" width="26" height="44" fill={CREAM} /><path d="M15 50V32a14 14 0 0 1 26 0v18z" fill={t.dark} /></>,
    square: (t) => <><rect width="56" height="56" fill={t.sel} /><rect x="10" y="10" width="36" height="36" fill={t.dark} /><circle cx="28" cy="28" r="11" fill={CREAM} /></>,
    hd: (t) => <><rect width="56" height="56" fill={t.dark} /><rect x="6" y="15" width="44" height="26" fill={t.light} /><path d="M6 41l14-14 10 10 6-6 14 10z" fill={t.main} /><circle cx="40" cy="23" r="4" fill={CREAM} /></>,
    portrait: (t) => <><rect width="56" height="56" fill={t.sel} /><rect x="13" y="6" width="30" height="44" fill={t.medium} /><circle cx="28" cy="22" r="7" fill={CREAM} /><path d="M17 50a11 11 0 0 1 22 0z" fill={t.dark} /></>,
    texture: (t) => <><rect width="56" height="56" fill={t.light} />{[[8, 8], [28, 8], [8, 28], [28, 28]].map(([x, y], i) => <rect key={i} x={x} y={y} width="20" height="20" fill={i % 3 ? CREAM : t.dark} />)}</>,
    sample: (t) => <><rect width="56" height="56" fill={t.medium} /><path d="M0 44l18-22 12 14 8-8 18 16v12H0z" fill={t.dark} /><circle cx="40" cy="16" r="7" fill={CREAM} /></>,
  },
  vector: {
    illustration: (t) => <><rect width="56" height="56" fill={t.sel} /><circle cx="37" cy="21" r="12" fill={t.main} /><path d="M8 46L24 16l16 30z" fill={t.dark} /></>,
    poster: (t) => <><rect width="56" height="56" fill={t.medium} /><rect x="14" y="5" width="28" height="46" fill={CREAM} /><circle cx="28" cy="22" r="9" fill={t.main} /><rect x="19" y="38" width="18" height="3" fill={t.dark} /></>,
    identity: (t) => <><rect width="56" height="56" fill={t.dark} /><path d="M10 10h18v18A18 18 0 0 1 10 10z" fill={t.main} /><path d="M28 28h18v18A18 18 0 0 1 28 28z" fill={t.light} /><circle cx="37" cy="19" r="7" fill={CREAM} /></>,
    icons: (t) => <><rect width="56" height="56" fill={t.sel} /><circle cx="18" cy="18" r="8" fill={t.main} /><rect x="30" y="10" width="16" height="16" rx="2" fill={t.dark} /><path d="M18 30l9 16H9z" fill={t.medium} /><path d="M30 46V30a16 16 0 0 1 16 16z" fill={t.light} /></>,
    social: (t) => <><rect width="56" height="56" fill={t.light} /><rect x="16" y="5" width="24" height="46" rx="4" fill={t.dark} /><rect x="19" y="14" width="18" height="18" fill={t.main} /><circle cx="28" cy="23" r="5" fill={CREAM} /></>,
    ui: (t) => <><rect width="56" height="56" fill={t.sel} /><rect x="6" y="10" width="44" height="34" rx="2.5" fill={t.dark} /><rect x="10" y="15" width="10" height="25" rx="1" fill={t.main} /><rect x="23" y="15" width="23" height="14" rx="1" fill={CREAM} /></>,
    sample: (t) => <><rect width="56" height="56" fill={t.light} /><rect x="14" y="5" width="28" height="46" fill={CREAM} /><path d="M19 30a9 9 0 0 1 18 0z" fill={t.main} /><path d="M14 40q7-4 14 0t14 0v11H14z" fill={t.dark} /></>,
  },
};

/** Plantillas propias o desconocidas: una hoja con su esquina de color. */
const fallback: Art = (t, id) => <>
  <rect width="56" height="56" fill={t.sel} />
  <rect x="14" y="8" width="28" height="40" rx="1.5" fill={CREAM} />
  <circle cx="42" cy="48" r="13" fill={t.main} clipPath={`url(#${id}f)`} />
  <defs><clipPath id={`${id}f`}><rect x="14" y="8" width="28" height="40" rx="1.5" /></clipPath></defs>
</>;

export function TemplateArt({ app, id, className }: { app: PaletteId; id: string; className?: string }) {
  const uid = useId().replace(/:/g, "");
  const art = ARTS[app]?.[id] ?? fallback;
  return (
    <svg aria-hidden="true" viewBox="0 0 56 56" preserveAspectRatio="xMidYMid slice" className={className}>
      {art(PALETTES[app], uid)}
    </svg>
  );
}
