import { LayoutGrid } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

import { tt } from "@/suite/i18n";
/** Botón para volver al menú principal de la suite desde cualquier app. */
export function SuiteHomeLink({ className, label = false }: { className?: string; label?: boolean }) {
  return (
    <Link
      to="/"
      title={tt("Volver al menú de Atelier")}
      aria-label={tt("Volver al menú de Atelier")}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
        label ? "h-8 px-2 text-sm" : "size-7",
        className,
      )}
    >
      <LayoutGrid className="size-4" />
      {label && <span>{tt("Atelier")}</span>}
    </Link>
  );
}
