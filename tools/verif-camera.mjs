// Vérification courte de la caméra (MJ + Joueur1) : un clic ne déplace jamais la vue ni ne fait
// défiler la fenêtre, la carte reste fixée au cadre, molette et +/− ciblés. Carte publiée requise.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { login, open } from "./p0/fvtt.mjs";

const browser = await open();
const errors = [];

for (const user of ["Gamemaster", "Joueur1"]) {
  const page = await login(browser, user);
  page.on("pageerror", (e) => errors.push(`[${user}] ${e.message}`));
  await page.addStyleTag({
    content: "#notifications, #notifications * { pointer-events: none !important; }"
  });
  await page.evaluate(() => game.modules.get("nexus-galactic-navigation").api.open());
  const nav = page.locator("#ngn-navigator");
  await nav.locator(".ngn-stage__image").waitFor();
  await page.waitForTimeout(600);
  // Transformation du stage + défilements éventuels des conteneurs.
  const view = () =>
    nav.evaluate((el) => ({
      stage: el.querySelector(".ngn-stage").style.transform,
      scroll: [".window-content", ".ngn-nav__main", ".ngn-viewport"].map((s) => {
        const c = el.querySelector(s);
        return `${c.scrollLeft},${c.scrollTop}`;
      })
    }));
  /** Image entièrement dans le cadre sur chaque axe où elle est plus grande, centrée sinon. */
  const framed = () =>
    nav.evaluate((el) => {
      const v = el.querySelector(".ngn-viewport").getBoundingClientRect();
      const i = el.querySelector(".ngn-stage__image").getBoundingClientRect();
      const ok = (a0, a1, b0, b1) =>
        a1 - a0 <= b1 - b0 + 1
          ? Math.abs((a0 + a1) / 2 - (b0 + b1) / 2) < 1.5
          : a0 <= b0 + 1 && a1 >= b1 - 1;
      return ok(i.left, i.right, v.left, v.right) && ok(i.top, i.bottom, v.top, v.bottom);
    });
  const before = await view();
  // Un lieu cliquable (pas recouvert par le vaisseau).
  const freeId = await nav.evaluate((el) =>
    [...el.querySelectorAll(".ngn-marker--poi")]
      .find((m) => {
        const r = m.querySelector(".ngn-marker__glyph").getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return hit?.closest("[data-marker-id]") === m;
      })
      ?.getAttribute("data-marker-id")
  );
  const known = nav.locator(`[data-marker-id="${freeId}"] .ngn-marker__glyph`);
  const box = await nav.locator(".ngn-viewport").boundingBox();

  await known.first().click();
  await nav.locator(".ngn-side:not(.is-collapsed)").waitFor();
  await page.waitForTimeout(300);
  assert.deepEqual(await view(), before, `${user} : vue déplacée au clic sur un lieu`);
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.85);
  await page.waitForTimeout(300);
  assert.deepEqual(await view(), before, `${user} : vue déplacée au clic sur le vide`);

  // Molette : le point sous le curseur reste en place (tant que le cadre ne bloque pas).
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4);
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -300);
  await page.waitForTimeout(200);
  assert.ok(await framed(), `${user} : image sortie du cadre après zoom`);
  // Glisser loin vers les bords : la carte reste collée au cadre.
  for (const [dx, dy] of [
    [900, 700],
    [-1800, -1400]
  ]) {
    const empty = await nav.evaluate((el) => {
      const r = el.querySelector(".ngn-viewport").getBoundingClientRect();
      for (let y = r.top + 30; y < r.bottom; y += 20)
        for (let x = r.left + 30; x < r.right - 320; x += 20)
          if (!document.elementFromPoint(x, y)?.closest("[data-marker-id]")) return { x, y };
    });
    await page.mouse.move(empty.x, empty.y);
    await page.mouse.down();
    await page.mouse.move(empty.x + dx / 2, empty.y + dy / 2, { steps: 4 });
    await page.mouse.move(empty.x + dx, empty.y + dy, { steps: 4 });
    await page.mouse.up();
    assert.ok(await framed(), `${user} : vide dans le cadre après glisser ${dx},${dy}`);
  }
  // Dézoom au maximum : image entière, centrée, sans saut au-delà.
  for (let i = 0; i < 12; i++) await nav.locator("[data-action=zoomOut]").click();
  const atMin = await view();
  await nav.locator("[data-action=zoomOut]").click();
  assert.deepEqual(await view(), atMin, `${user} : saut au zoom minimum`);
  assert.ok(await framed(), `${user} : image hors cadre au zoom minimum`);
  // + : le lieu sélectionné reste sous le même point de l'écran.
  await known.first().click();
  const poi = nav.locator(".ngn-marker--poi.is-selected .ngn-marker__glyph");
  const p0 = await poi.boundingBox();
  await nav.locator("[data-action=zoomIn]").click();
  const p1 = await poi.boundingBox();
  assert.ok(
    Math.abs(p1.x - p0.x) < 2 && Math.abs(p1.y - p0.y) < 2,
    `${user} : + non centré sur la sélection`
  );
  // Redimensionnement de la fenêtre : toujours dans le cadre.
  await page.evaluate(() =>
    foundry.applications.instances.get("ngn-navigator").setPosition({ width: 800, height: 560 })
  );
  await page.waitForTimeout(300);
  assert.ok(await framed(), `${user} : hors cadre après redimensionnement`);
  await page.evaluate(() =>
    document.querySelectorAll("#notifications li").forEach((e) => e.remove())
  );
  if (user === "Joueur1")
    await nav.screenshot({
      path: fileURLToPath(new URL("../docs/img/fiche-superposee.png", import.meta.url))
    });
  console.log(`OK ${user}`);
}
assert.deepEqual(errors, []);
await browser.close();
