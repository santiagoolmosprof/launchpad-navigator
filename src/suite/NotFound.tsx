import { Link } from "react-router-dom";
import { useAppTheme } from "./useAppTheme";

export default function NotFound() {
  useAppTheme("home", "Página no encontrada · Atelier");
  return (
    <div className="grid min-h-full place-items-center bg-background p-6 text-center">
      <div>
        <h1 className="font-display text-5xl font-medium">404</h1>
        <p className="mt-3 text-muted-foreground">Esta página no existe.</p>
        <Link to="/" className="mt-6 inline-block text-primary underline-offset-4 hover:underline">
          Volver al menú de Atelier
        </Link>
      </div>
    </div>
  );
}
