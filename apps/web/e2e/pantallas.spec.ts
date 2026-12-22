import { CENTRO_DEMO } from "@escolar/shared";
import { expect, type Page, test } from "@playwright/test";

/*
 * Prueba de humo de las pantallas: con cada usuario del centro de demostración, entra y abre cada
 * pantalla de su menú. Falla si alguna responde con error, sale en blanco, muestra «No se pudo cargar
 * esta pantalla» o tiene un error de JavaScript. No cambia datos: solo abre páginas.
 */

const demoPassword = process.env.SEED_DEMO_PASSWORD ?? "";
const superadminPassword = process.env.SEED_SUPERADMIN_PASSWORD ?? "";
const staffEmail = (role: string) => CENTRO_DEMO.staff.find(([r]) => r === role)?.[2] ?? "";

const USERS = [
  { cargo: "Dirección", email: staffEmail("admin"), password: demoPassword },
  { cargo: "Coordinación", email: staffEmail("coordinador"), password: demoPassword },
  { cargo: "Secretaría", email: staffEmail("secretaria"), password: demoPassword },
  { cargo: "Maestro", email: staffEmail("docente"), password: demoPassword },
  { cargo: "Familia", email: CENTRO_DEMO.family.email, password: demoPassword },
  { cargo: "Alumna", email: CENTRO_DEMO.student.email, password: demoPassword },
  {
    cargo: "Superadmin",
    email: process.env.SEED_SUPERADMIN_EMAIL ?? "superadmin@escolar.local",
    password: superadminPassword,
  },
];

/** Lo que una pantalla rota muestra en lugar de su contenido. */
const BROKEN_SCREEN =
  /No se pudo cargar esta pantalla|Ocurrió un error inesperado|Algo falló al abrir CONECTA/;

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/panel/);
}

/** Los enlaces de la pantalla que empiezan así (los que no están en el menú: las clases, las discusiones). */
async function linksTo(page: Page, prefix: string): Promise<string[]> {
  const hrefs = await page
    .locator(`main a[href^="${prefix}"]`)
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  return [...new Set(hrefs.map((href) => href.split("#")[0] ?? "").filter(Boolean))];
}

/** Las pantallas del menú (también las de los grupos cerrados: están en la página, escondidas). */
async function menuLinks(page: Page): Promise<string[]> {
  const hrefs = await page
    .locator('nav a[href^="/panel"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  return [...new Set(hrefs.map((href) => href.split("#")[0] ?? "").filter(Boolean))];
}

test.beforeAll(() => {
  if (!demoPassword || !superadminPassword) {
    throw new Error(
      "Faltan SEED_DEMO_PASSWORD y SEED_SUPERADMIN_PASSWORD (las de scripts/pantallas/levantar.sh)",
    );
  }
});

for (const user of USERS) {
  test(`${user.cargo}: todas las pantallas del menú abren sin errores`, async ({ page, baseURL }) => {
    const problems: string[] = [];
    const here = () => new URL(page.url()).pathname;
    page.on("pageerror", (error) => problems.push(`${here()}: error de JavaScript: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(`${here()}: error en la consola: ${message.text()}`);
    });
    page.on("response", (response) => {
      if (response.status() >= 500 && response.url().startsWith(baseURL ?? "")) {
        problems.push(`${here()}: respuesta ${response.status()} de ${new URL(response.url()).pathname}`);
      }
    });

    await login(page, user.email, user.password);
    const screens = ["/panel", ...(await menuLinks(page)).filter((href) => href !== "/panel")];
    expect(screens.length, "el menú no tiene pantallas").toBeGreaterThan(1);
    test
      .info()
      .annotations.push({ type: "pantallas", description: `${screens.length}: ${screens.join(" ")}` });

    const check = async (href: string) => {
      await test.step(href, async () => {
        const response = await page.goto(href);
        expect.soft(response?.status() ?? 0, `${href} respondió con error`).toBeLessThan(400);
        expect
          .soft(new URL(page.url()).pathname, `${href} mandó al inicio de sesión`)
          .not.toMatch(/^\/login/);
        const main = page.locator("main");
        await expect.soft(main, `${href} no tiene contenido`).toBeVisible();
        // Los datos llegan después del primer dibujo (y algunos inicios redirigen): espera a que se
        // vaya la pantalla de carga y haya contenido.
        await expect.soft
          .poll(
            async () => {
              const loading = await main.locator('[aria-busy="true"]').count();
              // biome-ignore lint/performance/useDomNodeTextContent: es el locator de Playwright; cuenta solo el texto que se ve.
              const text = (await main.innerText().catch(() => "")).trim();
              return loading === 0 && text.length > 20;
            },
            { message: `${href} se quedó cargando o salió en blanco`, timeout: 30_000 },
          )
          .toBe(true);
        await expect.soft(page.getByText(BROKEN_SCREEN), `${href} muestra un error`).toHaveCount(0);
      });
    };
    for (const href of screens) await check(href);

    // Con aula virtual: también cada clase y la primera discusión de un foro (no están en el menú).
    if (screens.includes("/panel/aula")) {
      await page.goto("/panel/aula");
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
      const rooms = (await linksTo(page, "/panel/aula/")).filter((href) => href.split("/").length === 4);
      let discussion: string | undefined;
      for (const room of rooms) {
        await check(room);
        discussion ??= (await linksTo(page, `${room}/foro/`))[0];
      }
      if (discussion) await check(discussion);
      // La demo deja discusiones en Matemáticas de 7.º: la maestra y la alumna las tienen que ver.
      if (user.cargo === "Maestro" || user.cargo === "Alumna") {
        expect.soft(discussion, "no aparece ninguna discusión del foro").toBeTruthy();
      }
    }
    expect(problems, "errores mientras se abrían las pantallas").toEqual([]);
  });
}
