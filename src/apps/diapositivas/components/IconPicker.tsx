/** Biblioteca de iconos: búsqueda en el conjunto completo y una selección habitual. */
import { useEffect, useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { tt } from "@/suite/i18n";

const COMMON = ["Star", "Heart", "Check", "X", "Plus", "ArrowRight", "ArrowUpRight", "TrendingUp", "TrendingDown", "ChartBar", "ChartPie", "Target", "Lightbulb", "Rocket", "Flag", "Trophy", "Award", "Zap", "Sparkles", "Globe", "MapPin", "Map", "Compass", "Calendar", "Clock", "Timer", "Users", "User", "UserCheck", "Handshake", "MessageCircle", "Mail", "Phone", "Camera", "Film", "Clapperboard", "Video", "Mic", "Music", "Headphones", "Image", "Palette", "PenTool", "Brush", "BookOpen", "GraduationCap", "Briefcase", "Building2", "House", "Factory", "Store", "ShoppingCart", "CreditCard", "Wallet", "PiggyBank", "Euro", "DollarSign", "Coins", "Gift", "Package", "Truck", "Plane", "Car", "Bike", "Leaf", "Sun", "Moon", "Cloud", "Droplet", "Flame", "Mountain", "Trees", "Recycle", "Shield", "ShieldCheck", "Lock", "Key", "Eye", "Search", "Settings", "Wrench", "Cpu", "Database", "Server", "Code", "Terminal", "Smartphone", "Laptop", "Monitor", "Wifi", "Cloud", "Link", "Share2", "Download", "Upload", "File", "FileText", "Folder", "Layers", "LayoutGrid", "Puzzle", "Infinity", "CircleCheck", "CircleAlert", "Info", "CircleHelp", "ThumbsUp", "Smile", "Coffee", "Utensils", "Stethoscope", "HeartPulse", "Activity", "Dna", "FlaskConical", "Atom", "Scale", "Gavel", "Megaphone", "Bell", "Bookmark", "Tag", "Quote"];

export function IconPicker({ onPick, onClose }: { onPick: (nodes: string, name: string) => void; onClose: () => void }) {
  const [icons, setIcons] = useState<Record<string, LucideIcon> | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => { let alive = true; void import("../lib/iconset").then((m) => { if (alive) setIcons(m.icons as Record<string, LucideIcon>); }); return () => { alive = false; }; }, []);
  const names = useMemo(() => {
    if (!icons) return [];
    const s = q.trim().toLowerCase().replace(/\s+/g, "");
    if (!s) return [...new Set(COMMON)].filter((n) => icons[n]);
    return Object.keys(icons).filter((n) => n.toLowerCase().includes(s)).slice(0, 160);
  }, [icons, q]);
  return (
    <div className="cl-modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cl-modal cl-icons-dlg" role="dialog" aria-label={tt("Iconos")}>
        <header><h2>{tt("Iconos")}</h2><button type="button" className="cl-x" onClick={onClose} aria-label={tt("Cerrar")}>×</button></header>
        <input className="st-input" autoFocus placeholder={tt("Buscar en inglés: arrow, star, chart…")} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }} />
        <div className="cl-icon-grid">
          {!icons && <p className="cl-hint">{tt("Cargando…")}</p>}
          {icons && !names.length && <p className="cl-hint">{tt("No hay iconos con ese nombre.")}</p>}
          {names.map((n) => { const I = icons![n]; return (
            <button key={n} type="button" title={n} aria-label={n} onClick={(e) => { const svg = e.currentTarget.querySelector("svg"); if (svg) onPick(svg.innerHTML, n); }}><I size={26} strokeWidth={2} /></button>
          ); })}
        </div>
        <p className="cl-hint">{tt("Iconos de Lucide (licencia ISC). Se insertan como formas que puedes colorear y escalar.")}</p>
      </div>
    </div>
  );
}
