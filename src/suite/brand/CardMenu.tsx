import * as DM from "@radix-ui/react-dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

export type CardMenuItem = { label: string; icon?: React.ReactNode; run: () => void; danger?: boolean };

/** Botón «…» de las tarjetas de archivo de Gremio (portada y bibliotecas). */
export function CardMenu({ label, items, className }: { label: string; items: CardMenuItem[]; className?: string }) {
  return (
    <DM.Root modal={false}>
      <DM.Trigger asChild>
        <button type="button" className={cn("gr-more", className)} aria-label={label} title={label} onClick={(e) => e.stopPropagation()}>
          <MoreHorizontal size={16} />
        </button>
      </DM.Trigger>
      <DM.Portal>
        <DM.Content className="gr-menu" align="end" sideOffset={6} onClick={(e) => e.stopPropagation()}>
          {items.map((it) => (
            <DM.Item key={it.label} className={cn("gr-menu-item", it.danger && "is-danger")} onSelect={() => it.run()}>
              {it.icon}{it.label}
            </DM.Item>
          ))}
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}
