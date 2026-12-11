import { defineConfig } from "@playwright/test";

/**
 * Pruebas de navegador de Goya, heredadas del paquete GOYA y adaptadas a Gremio:
 * la app vive en /foto y sus motores en src/apps/foto/engine.
 * - 3000: compilación de producción (service worker, sin conexión).
 * - 3001: servidor de desarrollo (las pruebas importan los motores desde /src).
 * Ejecutar: npm run build && npm run test:goya
 * (con GREMIO_CHROMIUM=<ruta> si el navegador no es el de esta versión de Playwright).
 */
export default defineConfig({
  testDir: ".",
  timeout: 45_000,
  use: {
    baseURL: "http://127.0.0.1:3000",
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    locale: "en-US",
    launchOptions: { executablePath: process.env.GREMIO_CHROMIUM || undefined, args: ["--enable-unsafe-swiftshader"] },
  },
  webServer: [
    { command: "npx vite preview --port 3000 --strictPort --host 127.0.0.1", url: "http://127.0.0.1:3000", reuseExistingServer: true, cwd: "../..", timeout: 120_000 },
    { command: "npx vite --port 3001 --strictPort --host 127.0.0.1", url: "http://127.0.0.1:3001", reuseExistingServer: true, cwd: "../..", timeout: 120_000 },
  ],
});
