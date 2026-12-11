import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import Launcher from "@/suite/Launcher";
import NotFound from "@/suite/NotFound";
import { PwaStatus } from "@/suite/pwa/PwaStatus";

import { tt } from "@/suite/i18n";
// Cada app se carga solo cuando se abre, para que el menú principal arranque rápido.
const VectorApp = lazy(() => import("@/apps/vector/VectorApp"));
const FolioApp = lazy(() => import("@/apps/folio/FolioApp"));
const GuionApp = lazy(() => import("@/apps/guion/GuionApp"));
const CajalApp = lazy(() => import("@/apps/hojas/CajalApp"));
const ClaraApp = lazy(() => import("@/apps/diapositivas/ClaraApp"));
const GoyaApp = lazy(() => import("@/apps/foto/GoyaApp"));

function Loading() {
  return <div className="grid h-full place-items-center text-sm text-muted-foreground">{tt("Cargando…")}</div>;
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
            <Route path="/hojas" element={<CajalApp />} />
            <Route path="/diapositivas" element={<ClaraApp />} />
            <Route path="/foto" element={<GoyaApp />} />
            <Route path="/goya" element={<GoyaApp />} />

            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
      <PwaStatus />
    </TooltipProvider>
  );
}
