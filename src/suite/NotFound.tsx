import { Link } from "react-router-dom";
import { useAppTheme } from "./useAppTheme";

import { tt } from "@/suite/i18n";
export default function NotFound() {
  useAppTheme("home", "Página no encontrada · Gremio");
  return (
    <div className="grid min-h-full place-items-center bg-background p-6 text-center">
      <div>
        <h1 className="text-4xl font-medium tracking-tight">404</h1>
        <p className="mt-3 text-muted-foreground">{tt("Esta página no existe.")}</p>
        <Link to="/" className="mt-6 inline-block underline underline-offset-4">
          {tt("Volver a la portada de Gremio")}
        </Link>
      </div>
    </div>
  );
}
