import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import path from "path";

export default defineConfig({
  server: { host: "::", port: 8080, hmr: { overlay: false } },
  plugins: [
    react(),
    tailwindcss(),
    // App instalable y sin conexión: el service worker guarda toda la suite
    // (también las apps que se cargan bajo demanda) en la primera visita.
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["favicon.ico", "icons/apple-touch-icon.png", "icons/icon.svg"],
      manifest: {
        id: "/",
        name: "Gremio — Suite creativa",
        short_name: "Gremio",
        description: "Ilustración vectorial, procesador de textos y escritura de guion, conectados y sin conexión.",
        lang: "es",
        start_url: "/",
        scope: "/",
        display: "standalone",
        display_override: ["window-controls-overlay", "standalone"],
        orientation: "any",
        background_color: "#F5F2EB",
        theme_color: "#C46F45",
        categories: ["productivity", "graphics", "design"],
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml" },
        ],
        shortcuts: [
          { name: "Gaudí", url: "/vector", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
          { name: "Pardo", url: "/folio", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
          { name: "Lope", url: "/guion", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
          { name: "Goya", url: "/foto", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
        ],
        file_handlers: [
          { action: "/", accept: { "application/vnd.gremio+json": [".gremio"], "application/vnd.atelier+json": [".atelier"] } },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,jpg,ico,woff,woff2,ttf,json}"],
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        // La primera instalación controla ya la pestaña abierta (sin conexión desde la primera visita).
        clientsClaim: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === "https://fonts.googleapis.com",
            handler: "StaleWhileRevalidate",
            options: { cacheName: "google-fonts-css" },
          },
          {
            urlPattern: ({ url }) => url.origin === "https://fonts.gstatic.com",
            handler: "CacheFirst",
            options: { cacheName: "google-fonts", expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime"],
  },
  build: {
    chunkSizeWarningLimit: 1500,
  },
});
