import { defineConfig, devices } from "@playwright/test";

/**
 * Pruebas de pantallas: entran con cada usuario del centro de demostración y abren todas las
 * pantallas de su menú. Necesitan CONECTA levantado con el centro de demostración
 * (scripts/pantallas/levantar.sh) y las mismas SEED_DEMO_PASSWORD y SEED_SUPERADMIN_PASSWORD.
 *
 *   pnpm --filter @escolar/web test:pantallas
 */
export default defineConfig({
  testDir: "./e2e",
  // Cada prueba recorre todas las pantallas de un usuario.
  timeout: 5 * 60_000,
  expect: { timeout: 15_000 },
  // Cada usuario en su propio navegador, tres a la vez.
  fullyParallel: true,
  workers: 3,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.PANTALLAS_URL ?? "http://localhost:3000",
    locale: "es-HN",
    timezoneId: "America/Tegucigalpa",
    screenshot: "only-on-failure",
    trace: "off",
  },
  projects: [{ name: "escritorio", use: { ...devices["Desktop Chrome"] } }],
});
