import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import Launcher from "@/suite/Launcher";
import NotFound from "@/suite/NotFound";

// Cada app se carga solo cuando se abre, para que el menú principal arranque rápido.
const VectorApp = lazy(() => import("@/apps/vector/VectorApp"));
const FolioApp = lazy(() => import("@/apps/folio/FolioApp"));
const GuionApp = lazy(() => import("@/apps/guion/GuionApp"));

function Loading() {
  return <div className="grid h-full place-items-center text-sm text-muted-foreground">Cargando…</div>;
}

export default function App() {
  return (
    <TooltipProvider>
      <BrowserRouter>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Launcher />} />
            <Route path="/vector" element={<VectorApp />} />
            <Route path="/folio" element={<FolioApp />} />
            <Route path="/guion/*" element={<GuionApp />} />

            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </TooltipProvider>
  );
}
