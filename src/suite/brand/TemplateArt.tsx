/**
 * Miniaturas de plantilla de Gremio: pequeñas composiciones Bauhaus en la paleta de la app
 * (lienzo de 160 × 100). Comparten módulos, cuartos de círculo y semicírculos con los banners,
 * así que una plantilla de Lope y una de Pardo se leen como parte del mismo sistema.
 */
import { CREAM, PALETTES, type PaletteId, type Tones } from "./palette";

const W = "#FFFFFF";
type Art = (t: Tones) => React.ReactNode;

/** Hoja blanca con renglones, base de varias miniaturas. */
const page = (x: number, y: number, w: number, h: number, ink: string, lines = 4, rot = 0) => (
  <g transform={rot ? `rotate(${rot} ${x + w / 2} ${y + h / 2})` : undefined}>
    <rect x={x} y={y} width={w} height={h} rx="2" fill={W} />
    {Array.from({ length: lines }, (_, i) => (
      <rect key={i} x={x + w * 0.16} y={y + h * 0.3 + i * h * 0.13} width={w * (i % 2 ? 0.5 : 0.68)} height={Math.max(1.6, h * 0.04)} rx="1" fill={ink} opacity="0.35" />
    ))}
  </g>
);

const ARTS: Partial<Record<PaletteId, Record<string, Art>>> = {
  guion: {
    film: (t) => <>
      <rect width="160" height="100" fill={t.sel} />
      <circle cx="52" cy="54" r="30" fill={t.main} />
      <circle cx="52" cy="54" r="9" fill={t.sel} />
      {[0, 72, 144, 216, 288].map((a) => <circle key={a} cx={52 + 19 * Math.cos((a * Math.PI) / 180)} cy={54 + 19 * Math.sin((a * Math.PI) / 180)} r="5" fill={t.dark} />)}
      <rect x="92" y="42" width="48" height="36" fill={t.dark} />
      <path d="M92 30h48v10H92z" fill={t.medium} />
      {[0, 1, 2, 3].map((i) => <path key={i} d={`M${96 + i * 12} 30l8 10h-5l-8-10z`} fill={CREAM} />)}
      <path d="M140 78V60a18 18 0 0 1-18 18z" fill={t.light} />
    </>,
    "tv-hour": (t) => <>
      <rect width="160" height="100" fill={t.light} />
      <rect x="34" y="18" width="92" height="58" rx="4" fill={t.dark} />
      <rect x="40" y="24" width="80" height="46" fill={t.sel} />
      <path d="M40 70V24a46 46 0 0 1 46 46z" fill={t.main} />
      <circle cx="104" cy="40" r="8" fill={t.medium} />
      <path d="M72 76h16l6 10H66z" fill={t.dark} />
    </>,
    multicam: (t) => <>
      <rect width="160" height="100" fill={t.sel} />
      <rect y="68" width="160" height="32" fill={t.light} />
      {[[38, t.dark], [80, t.main], [122, t.medium]].map(([x, c]) => <g key={x as number}>
        <rect x={(x as number) - 16} y="44" width="32" height="22" rx="3" fill={c as string} />
        <circle cx={(x as number) - 6} cy="36" r="8" fill={c as string} />
        <circle cx={(x as number) + 8} cy="36" r="8" fill={c as string} />
        <path d={`M${(x as number) - 4} 66h8l5 16h-18z`} fill={t.dark} opacity="0.55" />
      </g>)}
    </>,
    theatre: (t) => <>
      <rect width="160" height="100" fill={t.dark} />
      <path d="M30 100a50 30 0 0 1 100 0z" fill={t.medium} />
      <circle cx="80" cy="56" r="10" fill={CREAM} />
      <path d="M0 0h52a52 100 0 0 1-52 100z" fill={t.main} />
      <path d="M160 0h-52a52 100 0 0 0 52 100z" fill={t.main} />
      <rect width="160" height="10" fill={t.light} />
    </>,
    audio: (t) => <>
      <rect width="160" height="100" fill={t.sel} />
      <path d="M20 100V8a92 92 0 0 1 92 92z" fill={t.light} />
      <path d="M20 100V30a70 70 0 0 1 70 70z" fill={t.medium} />
      <path d="M20 100V52a48 48 0 0 1 48 48z" fill={t.main} />
      <path d="M20 100V74a26 26 0 0 1 26 26z" fill={t.dark} />
      {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={118 + i * 7} y={50 - [10, 22, 30, 18, 8][i]} width="4" height={[10, 22, 30, 18, 8][i] * 2} rx="2" fill={t.dark} />)}
    </>,
    comic: (t) => <>
      <rect width="160" height="100" fill={CREAM} />
      <rect x="14" y="12" width="62" height="36" fill={t.main} />
      <rect x="84" y="12" width="62" height="36" fill={t.light} />
      <rect x="14" y="54" width="132" height="34" fill={t.sel} />
      <path d="M14 88V54a34 34 0 0 1 34 34z" fill={t.dark} />
      <ellipse cx="114" cy="30" rx="18" ry="10" fill={W} />
      <path d="M104 37l-6 8 12-5z" fill={W} />
      <circle cx="110" cy="71" r="10" fill={t.medium} />
    </>,
    sample: (t) => <>
      <rect width="160" height="100" fill={t.light} />
      <path d="M86 26 160 6v40z" fill={CREAM} opacity="0.85" />
      <path d="M72 32h14l6 52H66z" fill={t.dark} />
      <rect x="70" y="20" width="18" height="12" fill={t.main} />
      <circle cx="79" cy="26" r="4" fill={CREAM} />
      <path d="M0 100V80a80 26 0 0 1 160 0v20z" fill={t.main} />
      <path d="M0 100V90a40 14 0 0 1 80 0v10z" fill={t.dark} />
    </>,
  },
  folio: {
    propuesta: (t) => <>
      <rect width="160" height="100" fill={t.sel} />
      <g transform="rotate(-3 80 50)">
        <rect x="50" y="10" width="60" height="82" rx="2" fill={W} />
        <rect x="50" y="10" width="60" height="34" fill={t.main} />
        <path d="M110 44V10a34 34 0 0 0-34 34z" fill={t.dark} />
        <circle cx="64" cy="27" r="7" fill={t.light} />
        <rect x="58" y="52" width="38" height="4" rx="1" fill={t.dark} />
        {[0, 1, 2].map((i) => <rect key={i} x="58" y={62 + i * 7} width={i === 2 ? 26 : 44} height="2" rx="1" fill={t.dark} opacity="0.3" />)}
      </g>
    </>,
    carta: (t) => <>
      <rect width="160" height="100" fill={t.light} />
      {page(58, 8, 46, 58, t.dark, 4, 6)}
      <rect x="34" y="42" width="92" height="48" rx="2" fill={CREAM} />
      <path d="M34 42h92L80 72z" fill={t.dark} />
      <circle cx="80" cy="70" r="6" fill={t.main} />
    </>,
    acta: (t) => <>
      <rect width="160" height="100" fill={t.sel} />
      <rect x="46" y="8" width="68" height="86" rx="2" fill={W} />
      <rect x="46" y="8" width="68" height="14" fill={t.main} />
      {[0, 1, 2, 3, 4].map((i) => <g key={i}>
        <circle cx="58" cy={34 + i * 12} r="3.5" fill={i < 3 ? t.main : "none"} stroke={t.main} strokeWidth="1.5" />
        <rect x="66" y={33 + i * 12} width={[38, 30, 36, 24, 32][i]} height="2.4" rx="1" fill={t.dark} opacity="0.35" />
      </g>)}
      <path d="M114 94V72a22 22 0 0 0-22 22z" fill={t.light} />
    </>,
    academico: (t) => <>
      <rect width="160" height="100" fill={t.medium} />
      <path d="M80 22c-14-6-30-6-44-2v62c14-4 30-4 44 2z" fill={W} />
      <path d="M80 22c14-6 30-6 44-2v62c-14-4-30-4-44 2z" fill={CREAM} />
      <rect x="78" y="20" width="4" height="66" fill={t.dark} />
      {[0, 1, 2, 3].map((i) => <rect key={i} x="44" y={34 + i * 9} width={i === 3 ? 18 : 28} height="2" rx="1" fill={t.dark} opacity="0.35" />)}
      <circle cx="102" cy="44" r="12" fill={t.main} />
      <path d="M90 74h24V62a12 12 0 0 0-24 12z" fill={t.dark} opacity="0.75" />
    </>,
    combinar: (t) => <>
      <rect width="160" height="100" fill={t.sel} />
      <rect x="40" y="22" width="50" height="66" rx="2" fill={t.light} />
      <rect x="55" y="16" width="50" height="66" rx="2" fill={t.medium} />
      {page(70, 10, 50, 66, t.dark, 3)}
      <path d="M70 10h26a26 26 0 0 1-26 26z" fill={t.main} />
    </>,
  },
  vector: {
    illustration: (t) => <>
      <rect width="160" height="100" fill={t.sel} />
      <circle cx="58" cy="52" r="32" fill={t.main} />
      <path d="M90 84V52a32 32 0 0 1 32 32z" fill={t.dark} />
      <path d="M22 76C48 20 104 96 138 30" fill="none" stroke={t.dark} strokeWidth="2.5" />
      <path d="M138 30 150 14M138 30l-18 6" stroke={t.dark} strokeWidth="1" />
      {[[22, 76], [138, 30]].map(([x, y]) => <rect key={x} x={x - 3.5} y={y - 3.5} width="7" height="7" fill={W} stroke={t.dark} strokeWidth="1.5" />)}
      <circle cx="150" cy="14" r="3" fill={t.dark} /><circle cx="120" cy="36" r="3" fill={t.dark} />
    </>,
    poster: (t) => <>
      <rect width="160" height="100" fill={t.light} />
      <rect x="52" y="8" width="56" height="84" fill={CREAM} />
      <circle cx="80" cy="38" r="20" fill={t.main} />
      <path d="M52 92V70a22 22 0 0 1 22 22z" fill={t.dark} />
      <rect x="60" y="66" width="40" height="5" fill={t.dark} />
      <rect x="60" y="75" width="26" height="2.4" fill={t.dark} opacity="0.4" />
      <path d="M108 8v24a24 24 0 0 1-24-24z" fill={t.medium} />
    </>,
    identity: (t) => <>
      <rect width="160" height="100" fill={t.sel} />
      <rect x="18" y="20" width="56" height="56" fill={t.main} />
      <path d="M18 76V20a56 56 0 0 1 56 56z" fill={t.dark} />
      <circle cx="58" cy="36" r="10" fill={CREAM} />
      <g transform="rotate(-8 116 56)">
        <rect x="88" y="38" width="58" height="36" rx="2" fill={W} />
        <circle cx="100" cy="50" r="5" fill={t.main} />
        <rect x="96" y="62" width="30" height="3" rx="1" fill={t.dark} />
      </g>
    </>,
    icons: (t) => <>
      <rect width="160" height="100" fill={CREAM} />
      {[[0, 0, t.main, "c"], [1, 0, t.dark, "q"], [2, 0, t.medium, "h"], [0, 1, t.light, "q"], [1, 1, t.main, "h"], [2, 1, t.dark, "c"]].map(([cx, cy, c, k]) => {
        const x = 30 + (cx as number) * 40, y = 14 + (cy as number) * 40, s = 30;
        return <g key={`${cx}${cy}`}>
          <rect x={x} y={y} width={s} height={s} rx="6" fill={t.sel} />
          {k === "c" && <circle cx={x + s / 2} cy={y + s / 2} r="9" fill={c as string} />}
          {k === "q" && <path d={`M${x + 7} ${y + 23}V${y + 7}a16 16 0 0 1 16 16z`} fill={c as string} />}
          {k === "h" && <path d={`M${x + 6} ${y + 12}h18a9 9 0 0 1-18 0z`} fill={c as string} />}
        </g>;
      })}
    </>,
    social: (t) => <>
      <rect width="160" height="100" fill={t.medium} />
      <g transform="rotate(-6 56 52)"><rect x="28" y="24" width="56" height="56" rx="3" fill={CREAM} /><circle cx="56" cy="52" r="16" fill={t.main} /></g>
      <g transform="rotate(5 106 48)"><rect x="80" y="18" width="56" height="56" rx="3" fill={W} /><path d="M80 74V50a24 24 0 0 1 24 24z" fill={t.dark} /><rect x="112" y="26" width="16" height="16" fill={t.light} /></g>
    </>,
    ui: (t) => <>
      <rect width="160" height="100" fill={t.sel} />
      <rect x="20" y="14" width="120" height="76" rx="4" fill={W} />
      <rect x="20" y="14" width="120" height="12" rx="4" fill={t.dark} />
      {[0, 1, 2].map((i) => <circle key={i} cx={28 + i * 7} cy="20" r="2" fill={CREAM} />)}
      <rect x="28" y="34" width="40" height="48" rx="2" fill={t.main} />
      <path d="M28 82V58a24 24 0 0 1 24 24z" fill={t.dark} opacity="0.6" />
      <rect x="76" y="34" width="56" height="6" rx="2" fill={t.dark} opacity="0.7" />
      <rect x="76" y="46" width="44" height="3" rx="1" fill={t.dark} opacity="0.3" />
      <rect x="76" y="70" width="28" height="10" rx="5" fill={t.medium} />
    </>,
    sample: (t) => <>
      <rect width="160" height="100" fill={t.main} />
      <circle cx="80" cy="50" r="34" fill={t.light} />
      <path d="M46 50a34 34 0 0 1 68 0z" fill={t.dark} />
      <path d="M0 100V68a32 32 0 0 1 32 32z" fill={CREAM} />
      <path d="M160 0v32a32 32 0 0 1-32-32z" fill={t.sel} />
      <rect x="118" y="70" width="22" height="22" fill={t.dark} />
    </>,
  },
};

const fallback: Art = (t) => <>
  <rect width="160" height="100" fill={t.sel} />
  {page(56, 10, 48, 80, t.dark, 5)}
  <path d="M104 90V66a24 24 0 0 0-24 24z" fill={t.main} />
</>;

export function TemplateArt({ app, id, className }: { app: PaletteId; id: string; className?: string }) {
  const tones = PALETTES[app];
  const art = ARTS[app]?.[id] ?? fallback;
  return (
    <svg aria-hidden="true" viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" className={className}>
      {art(tones)}
    </svg>
  );
}
