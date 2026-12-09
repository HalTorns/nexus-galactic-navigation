// Recette 0.1 : trois clients (MJ, Joueur1, Joueur2) sur le monde galactic-nav-test.
// Prérequis : serveur de test lancé sur tools/p0/fvtt.mjs#URL, monde lancé (tools/setup-world.mjs),
// utilisateurs et module activé (tools/setup-users.mjs), build lié (npm run build && npm run link).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { login, open } from "./p0/fvtt.mjs";

const MOD = "nexus-galactic-navigation";
const CHANNEL = `module.${MOD}`;
const IMAGE = `modules/${MOD}/assets/sample/secteur-exemple.webp`;
const MAP_NAME = "Secteur de recette";
const POIS = [
  { name: "Station Aurore", discovery: "known", at: { x: 0.3, y: 0.3 } },
  { name: "Épave silencieuse", discovery: "detected", at: { x: 0.7, y: 0.35 } },
  { name: "Base secrète", discovery: "hidden", at: { x: 0.5, y: 0.75 } }
];
const SHIP_AT = { x: 0.15, y: 0.6 };
const FREE_AT = { x: 0.85, y: 0.8 };
const TOL = 0.006;
const shots = new URL("../docs/img/", import.meta.url);
await mkdir(shots, { recursive: true });

const results = [];
async function step(name, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push(`OK   ${name} (${Date.now() - started} ms)`);
    console.log(`OK   ${name}`);
  } catch (error) {
    results.push(`FAIL ${name} : ${error.message.split("\n")[0]}`);
    console.log(`FAIL ${name}\n${error.stack}`);
    throw error;
  }
}

// ---- helpers ---------------------------------------------------------------------------

const errors = [];
const IGNORED = /WebGL|GL Driver|GPU|favicon|Failed to load resource.*404/;
function watch(page, user) {
  page.on("console", (m) => {
    if (m.type() === "error" && !IGNORED.test(m.text())) errors.push(`[${user}] ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`[${user}] pageerror: ${e.message}`));
}
const prepare = (page) =>
  page.addStyleTag({
    content: "#notifications, #notifications * { pointer-events: none !important; }"
  });

async function join(browser, user) {
  const page = await login(browser, user);
  // Sans GPU, le rendu logiciel du canevas sature les clients (minuteries ~3× trop lentes) :
  // la recette tourne sans canevas, l'interface du module étant indépendante de la scène.
  if (!(await page.evaluate(() => game.settings.get("core", "noCanvas")))) {
    await page.evaluate(() => game.settings.set("core", "noCanvas", true));
    await page.reload();
    await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 90000 });
  }
  watch(page, user);
  await prepare(page);
  return page;
}

const state = (page) => page.evaluate((mod) => game.settings.get(mod, "state"), MOD);
const waitState = (page, predicate, arg, timeout = 15000) =>
  page.waitForFunction(
    ({ mod, src, arg }) =>
      new Function("s", "arg", `return (${src})(s, arg);`)(game.settings.get(mod, "state"), arg),
    { mod: MOD, src: predicate.toString(), arg },
    { timeout }
  );
const fab = (page) => page.locator("button.ngn-fab");
const nav = (page) => page.locator("#ngn-navigator");
const editor = (page) => page.locator("[id^=ngn-editor-]");
const marker = (root, id) => root.locator(`[data-marker-id="${id}"]`);
const userId = (page, name) => page.evaluate((n) => game.users.getName(n).id, name);

async function imageRect(root) {
  const img = root.locator(".ngn-stage__image");
  await img.evaluate((el) =>
    el.complete && el.naturalWidth
      ? null
      : new Promise((r) => el.addEventListener("load", r, { once: true }))
  );
  // Attendre la fin de la mise en place (ouverture de fenêtre, ajustement) : deux mesures égales.
  let box = await img.boundingBox();
  for (let i = 0; i < 20; i++) {
    await root.page().waitForTimeout(100);
    const next = await img.boundingBox();
    if (JSON.stringify(next) === JSON.stringify(box)) return box;
    box = next;
  }
  return box;
}

async function clickMap(root, point) {
  const box = await imageRect(root);
  await root.page().mouse.click(box.x + point.x * box.width, box.y + point.y * box.height);
}

/** Position normalisée affichée d'un marqueur (centre du glyphe rapporté à l'image). */
async function shown(root, id) {
  const box = await imageRect(root);
  // Ancre du marqueur (translate dans la couche) : indépendante de la rotation du glyphe.
  const g = await marker(root, id).evaluate((el) => {
    const [x, y] = el.style.transform.match(/-?[\d.]+/g).map(Number);
    const layer = el.parentElement.getBoundingClientRect();
    return { x: layer.left + x, y: layer.top + y };
  });
  return {
    x: (g.x - box.x) / box.width,
    y: (g.y - box.y) / box.height
  };
}
const near = (a, b, tol = TOL) => Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol;

async function capture(page, locator, name) {
  await page.evaluate(() => {
    // Ni bandeaux ni infobulle résiduelle sur les captures.
    document.querySelectorAll("#notifications li").forEach((el) => el.remove());
    game.tooltip?.deactivate?.();
  });
  await locator.screenshot({ path: fileURLToPath(new URL(name, shots)) });
}

/** Intention brute par le socket du module (comme un client modifié), réponse de l'autorité. */
const rawCommand = (page, command) =>
  page.evaluate(
    ({ channel, command }) =>
      new Promise((resolve) => {
        const requestId = foundry.utils.randomID();
        const handler = (msg) => {
          if (msg?.type !== "reply" || msg.requestId !== requestId) return;
          game.socket.off(channel, handler);
          resolve(msg);
        };
        game.socket.on(channel, handler);
        game.socket.emit(
          channel,
          { type: "command", requestId, command },
          { recipients: [game.users.activeGM.id] }
        );
        setTimeout(() => resolve({ ok: null, error: "timeout" }), 8000);
      }),
    { channel: CHANNEL, command }
  );

/** Échantillonne toutes les 50 ms la position affichée du vaisseau pendant un voyage. */
const sampleShip = (page) =>
  page.evaluate(
    (mod) =>
      new Promise((resolve) => {
        const out = [];
        let t0 = null;
        const timer = setInterval(() => {
          const s = game.settings.get(mod, "state");
          const root = document.querySelector("#ngn-navigator");
          const el = root?.querySelector('[data-marker-id="__ship"]');
          const img = root?.querySelector(".ngn-stage__image");
          if (s.phase === "travelling" && t0 === null) t0 = performance.now();
          if (t0 !== null && el && img) {
            const [x, y] = el.style.transform.match(/-?[\d.]+/g).map(Number);
            const layer = el.parentElement.getBoundingClientRect();
            const r = img.getBoundingClientRect();
            out.push({
              t: Math.round(performance.now() - t0),
              x: (layer.left + x - r.left) / r.width,
              y: (layer.top + y - r.top) / r.height,
              phase: s.phase,
              impact: el.classList.contains("is-impact")
            });
          }
          if (t0 !== null && s.phase === "idle") {
            clearInterval(timer);
            resolve(out);
          }
        }, 50);
        setTimeout(() => {
          clearInterval(timer);
          resolve(out);
        }, 15000);
      }),
    MOD
  );

/** Glissement continu : avance sans recul, passe par le milieu, aucun saut à la finalisation. */
function checkGlide(samples, origin, final, label) {
  const moving = samples.filter((s) => s.phase === "travelling");
  const d = (p) => Math.hypot(p.x - origin.x, p.y - origin.y);
  const total = d(final);
  const distinct = new Set(moving.map((s) => `${s.x.toFixed(4)},${s.y.toFixed(4)}`)).size;
  // Une interruption précoce dure moins de 1 s : exigence proportionnelle aux échantillons.
  assert.ok(
    distinct >= 8 && distinct >= 0.4 * moving.length,
    `${label} : ${distinct} positions distinctes sur ${moving.length} échantillons`
  );
  for (let i = 1; i < moving.length; i++)
    assert.ok(d(moving[i]) >= d(moving[i - 1]) - 1e-4, `${label} : recul à ${moving[i].t} ms`);
  const middle = moving.filter((s) => d(s) > 0.2 * total && d(s) < 0.8 * total).length;
  assert.ok(middle >= 3, `${label} : ${middle} échantillons en milieu de trajet`);
  // Écart entre la dernière image animée et la position officielle. Sur ce banc (3 clients sur
  // une machine), des images sautées juste avant la finalisation donnent jusqu’à ~3 % ; au-delà, c’est un saut.
  const gap = Math.hypot(moving.at(-1).x - final.x, moving.at(-1).y - final.y);
  assert.ok(gap < 0.04, `${label} : saut de ${gap.toFixed(4)} à la finalisation`);
  return `${label} ${distinct} positions, écart final ${(gap * 100).toFixed(2)} %`;
}

async function closeNav(page) {
  await page.evaluate(() => foundry.applications.instances.get("ngn-navigator")?.close());
  await nav(page).waitFor({ state: "detached" });
}

// ---- recette ---------------------------------------------------------------------------

const browser = await open();
const gm = await join(browser, "Gamemaster");
await gm.evaluate((mod) => game.settings.set(mod, "state", {}), MOD);
const p1 = await join(browser, "Joueur1");
const p2 = await join(browser, "Joueur2");
const players = [p1, p2];
const all = [gm, p1, p2];
const ids = {};
let mapId;

await step(
  "Bouton flottant : présent partout, grisé chez les joueurs sans carte publiée",
  async () => {
    for (const page of all) await fab(page).waitFor();
    assert.equal(await fab(gm).getAttribute("aria-disabled"), "false");
    for (const page of players) {
      assert.equal(await fab(page).getAttribute("aria-disabled"), "true");
      assert.match(await fab(page).getAttribute("aria-label"), /aucune carte publiée/);
      await fab(page).click({ force: true });
      await page.waitForTimeout(300);
      assert.equal(await nav(page).count(), 0);
    }
  }
);

await step("Éditeur : carte avec image d'exemple et trois lieux, sauvegarde", async () => {
  await fab(gm).click({ button: "right" });
  await gm.locator("#ngn-manager [data-action=create]").click();
  const ed = editor(gm);
  await ed.locator("input[name=mapName]").fill(MAP_NAME);
  await ed.locator("[data-action=background]").click();
  const picker = gm.locator("#file-picker");
  await picker.locator("input[name=file]").fill(IMAGE);
  await picker.locator("button[type=submit]").click();
  await ed.locator(".ngn-viewport:not(.is-empty)").waitFor();
  for (const poi of POIS) {
    await ed.locator("[data-tool=add]").click();
    await clickMap(ed, poi.at);
    const form = ed.locator(".ngn-poi-form");
    await form.locator("input[name=name]").fill(poi.name);
    await form.locator("select[name=discovery]").selectOption(poi.discovery);
  }
  await ed.locator("[data-action=save]").click();
  await waitState(
    gm,
    (s, name) => s.maps?.[0]?.name === name && s.maps[0].pois.length === 3,
    MAP_NAME
  );
  const saved = (await state(gm)).maps[0];
  mapId = saved.id;
  for (const poi of POIS) {
    const stored = saved.pois.find((p) => p.name === poi.name);
    assert.ok(stored, poi.name);
    assert.equal(stored.discovery, poi.discovery);
    assert.ok(
      near(stored.position, poi.at, 0.002),
      `${poi.name} position ${JSON.stringify(stored.position)}`
    );
    ids[poi.discovery] = stored.id;
  }
  assert.equal(saved.background.path, IMAGE);
  assert.ok(saved.background.width > 0 && saved.background.height > 0);
  await ed.locator(`[data-marker-id="${ids.known}"]`).click();
  await capture(gm, ed, "editeur.png");
  await ed.locator("[data-action=close]").first().click();
  await ed.waitFor({ state: "detached" });
});

await step("Gestionnaire : publication avec placement manuel", async () => {
  const manager = gm.locator("#ngn-manager");
  await capture(gm, manager, "gestionnaire.png");
  await manager.locator(`[data-map-id="${mapId}"] [data-action=publish]`).click();
  const placement = gm.locator("#ngn-placement");
  assert.equal(await placement.locator("[data-action=confirm]").isDisabled(), true);
  // Rien n'est publié avant confirmation.
  assert.equal((await state(gm)).activeMapId, null);
  await clickMap(placement, SHIP_AT);
  await placement.locator("[data-action=confirm]").click();
  await waitState(gm, (s, id) => s.activeMapId === id && !!s.position, mapId);
  const s = await state(gm);
  assert.ok(near(s.position.point, SHIP_AT, 0.002));
  await nav(gm).waitFor();
  await gm.evaluate(() => foundry.applications.instances.get("ngn-manager").close());
  for (const page of players) {
    await waitState(page, (s) => !!s.activeMapId);
    assert.equal(await fab(page).getAttribute("aria-disabled"), "false");
  }
});

await step(
  "Joueur : lieu masqué absent du DOM, détecté « Lieu inconnu », nom au survol",
  async () => {
    for (const page of players) {
      await fab(page).click();
      const root = nav(page);
      await marker(root, ids.known).waitFor();
      assert.equal(await marker(root, ids.hidden).count(), 0);
      const html = await root.evaluate((el) => el.outerHTML);
      assert.ok(
        !html.includes("Base secrète") && !html.includes(ids.hidden),
        "fuite du lieu masqué"
      );
      assert.ok(!html.includes("Épave silencieuse"), "fuite du nom détecté");
      assert.equal(await marker(root, ids.detected).getAttribute("aria-label"), "Lieu inconnu");
      const label = marker(root, ids.known).locator(".ngn-marker__label");
      assert.equal(await label.isVisible(), false);
      await marker(root, ids.known).locator(".ngn-marker__glyph").hover();
      await label.waitFor({ state: "visible" });
      assert.equal(await label.textContent(), "Station Aurore");
      // Fiche du lieu détecté : aucune information.
      await marker(root, ids.detected).locator(".ngn-marker__glyph").click();
      assert.equal(await root.locator(".ngn-sheet__name").textContent(), "Lieu inconnu");
      assert.equal(await root.locator(".ngn-sheet__description").count(), 0);
    }
    // Côté MJ : les trois lieux.
    for (const id of Object.values(ids)) await marker(nav(gm), id).waitFor();
  }
);

await step("Sécurité : intentions MJ refusées pour un joueur", async () => {
  for (const command of [
    {
      action: "depart",
      destination: { kind: "point", point: FREE_AT },
      danger: 0,
      dangerVisible: false
    },
    { action: "setLock", locked: true },
    { action: "moveShip", point: FREE_AT },
    { action: "finalize", travelId: "x" }
  ]) {
    const reply = await rawCommand(p2, command);
    assert.equal(reply.ok, false, `${command.action} accepté pour un joueur`);
  }
  // Destination vers un lieu masqué : refusée.
  const s = await state(p1);
  const reply = await rawCommand(p1, {
    action: "request",
    mapId,
    mapRevision: s.maps[0].revision,
    destination: { kind: "poi", poiId: ids.hidden }
  });
  assert.equal(reply.ok, false, "demande vers un lieu masqué acceptée");
  assert.equal((await state(gm)).phase, "idle");
});

await step("Demande d'un joueur, seconde demande refusée", async () => {
  const root = nav(p1);
  await marker(root, ids.known).locator(".ngn-marker__glyph").click();
  await capture(p1, root, "navigateur-joueur.png");
  await root.locator("[data-action=request]").click();
  await waitState(gm, (s) => s.phase === "pending");
  // Joueur2 : bouton désactivé dans l'interface…
  const root2 = nav(p2);
  await clickMap(root2, FREE_AT);
  await root2.locator("[data-action=request]").waitFor();
  assert.equal(await root2.locator("[data-action=request]").isDisabled(), true);
  // …et refus par l'autorité d'une intention envoyée quand même.
  const s = await state(p2);
  const reply = await rawCommand(p2, {
    action: "request",
    mapId,
    mapRevision: s.maps[0].revision,
    destination: { kind: "point", point: FREE_AT }
  });
  assert.equal(reply.ok, false);
  assert.equal((await state(gm)).pending.requesterId, await userId(gm, "Joueur1"));
  await nav(gm).locator("[data-action=approve]").waitFor();
  assert.match(
    await nav(p2).locator(".ngn-status").textContent(),
    /Joueur1 demande un voyage vers Station Aurore/
  );
  await capture(gm, nav(gm), "mj-demande.png");
});

await step("Refus du MJ", async () => {
  await nav(gm).locator("[data-action=refuse]").click();
  await waitState(gm, (s) => s.phase === "idle" && !s.pending);
  await p1.locator("#notifications", { hasText: "Le MJ a refusé la demande de voyage." }).waitFor();
});

await step(
  "Autorisation N0 : arrivée exacte en ~3 s, positions identiques, carte ouverte chez les joueurs",
  async () => {
    const root = nav(p1);
    await marker(root, ids.known).locator(".ngn-marker__glyph").click();
    await root.locator("[data-action=request]").click();
    await waitState(gm, (s) => s.phase === "pending");
    for (const page of players) await closeNav(page);
    const approve = nav(gm).locator("[data-action=approve]");
    await approve.waitFor();
    await nav(gm).locator("select[name=approve-danger]").selectOption("0");
    // Joueur2 a « réduire les animations » (Windows : effets d'animation désactivés).
    await p2.emulateMedia({ reducedMotion: "reduce" });
    const origin = (await state(gm)).position.point;
    const samples = all.map(sampleShip);
    // Chaque client note l'heure serveur à laquelle il voit le départ puis l'arrivée.
    const timings = all.map((page) =>
      page.evaluate(
        (mod) =>
          new Promise((resolve) => {
            const seen = {};
            const timer = setInterval(() => {
              const s = game.settings.get(mod, "state");
              if (s.phase === "travelling" && !seen.start) seen.start = s.travel.startedAt;
              if (seen.start && s.phase === "idle") {
                clearInterval(timer);
                resolve(game.time.serverTime - seen.start);
              }
            }, 10);
          }),
        MOD
      )
    );
    await approve.click();
    await waitState(gm, (s) => s.phase === "travelling");
    for (const page of players) await nav(page).waitFor({ timeout: 3000 });
    await p1.waitForTimeout(1300);
    await capture(p1, nav(p1), "voyage-en-cours.png");
    const durations = await Promise.all(timings);
    for (const d of durations) assert.ok(d >= 2950 && d < 4000, `durée ${d} ms`);
    const target = (await state(gm)).maps[0].pois.find((p) => p.id === ids.known).position;
    for (const page of all) await waitState(page, (s) => s.phase === "idle");
    const positions = await Promise.all(all.map(async (p) => (await state(p)).position));
    for (const pos of positions) assert.deepEqual(pos, positions[0]);
    assert.deepEqual(positions[0].point, target);
    for (const page of all)
      assert.ok(near(await shown(nav(page), "__ship"), target), "marqueur du vaisseau");
    const glides = (await Promise.all(samples)).map((list, i) =>
      checkGlide(list, origin, target, ["MJ", "J1", "J2 (animations réduites)"][i])
    );
    results.push(`     glissement N0 : ${glides.join(" ; ")}`);
    results.push(`     durée N0 (heure serveur, MJ/J1/J2) : ${durations.join(" / ")} ms`);
  }
);

await step("Départ direct MJ N5 : arrêt intermédiaire, alerte chez tous", async () => {
  const origin = (await state(gm)).position.point;
  const root = nav(gm);
  await clickMap(root, FREE_AT);
  await root.locator("select[name=depart-danger]").selectOption("5");
  const samples = [gm, p1].map(sampleShip);
  await root.locator("[data-action=depart]").click();
  // Onde rouge à l'arrêt, avant l'alerte.
  await gm
    .locator('#ngn-navigator [data-marker-id="__ship"].is-impact')
    .waitFor({ timeout: 10000 });
  await capture(gm, nav(gm), "voyage-impact.png");
  // Joueur2 ferme la carte pendant le trajet : OK sur l'alerte doit la rouvrir (AC36).
  await nav(p2).waitFor();
  await closeNav(p2);
  for (const page of all) {
    const alert = page.locator(".ngn-alert");
    await alert.waitFor({ timeout: 10000 });
    assert.match(await alert.textContent(), /Voyage interrompu !/);
  }
  await capture(p1, p1.locator("body"), "alerte-interruption.png");
  const s = await state(gm);
  const p = s.position.point;
  const t = (p.x - origin.x) / (FREE_AT.x - origin.x);
  assert.ok(t > 0.09 && t < 0.91, `arrêt à ${t}`);
  assert.ok(Math.abs(origin.y + t * (FREE_AT.y - origin.y) - p.y) < 1e-6, "arrêt hors trajectoire");
  for (const page of all) {
    assert.deepEqual((await state(page)).position, s.position);
    await page.locator(".ngn-alert button[data-action=ok]").click();
    await page.locator(".ngn-alert").waitFor({ state: "detached" });
    assert.ok(near(await shown(nav(page), "__ship"), p), "marqueur du vaisseau après arrêt");
  }
  const lists = await Promise.all(samples);
  const glides = lists.map((list, i) => checkGlide(list, origin, p, ["MJ", "J1"][i]));
  assert.ok(
    lists.every((list) => list.some((sample) => sample.impact)),
    "onde d’impact absente à l’arrêt"
  );
  results.push(`     glissement N5 : ${glides.join(" ; ")}`);
  results.push(`     arrêt N5 à ${(t * 100).toFixed(1)} % du trajet`);
});

await step("Verrouillage puis déverrouillage", async () => {
  await nav(gm).locator("[data-action=lock]").click();
  for (const page of players) {
    await nav(page).waitFor({ state: "detached" });
    await page.waitForFunction(
      () => document.querySelector(".ngn-fab").getAttribute("aria-disabled") === "true"
    );
    assert.match(await fab(page).getAttribute("aria-label"), /verrouillée/);
    await fab(page).click({ force: true });
    await page.waitForTimeout(300);
    assert.equal(await nav(page).count(), 0);
  }
  const s = await state(p1);
  const reply = await rawCommand(p1, {
    action: "request",
    mapId,
    mapRevision: s.maps[0].revision,
    destination: { kind: "point", point: FREE_AT }
  });
  assert.equal(reply.ok, false, "demande acceptée pendant le verrouillage");
  await nav(gm).locator("[data-action=lock]").click();
  for (const page of players)
    await page.waitForFunction(
      () => document.querySelector(".ngn-fab").getAttribute("aria-disabled") === "false"
    );
});

await step("Zoom, déplacement et redimensionnement ne changent pas les coordonnées", async () => {
  await fab(p1).click();
  const root = nav(p1);
  await marker(root, ids.known).waitFor();
  const before = await state(p1);
  const poi = before.maps[0].pois.find((p) => p.id === ids.known).position;
  const check = async (what) => {
    assert.ok(near(await shown(root, ids.known), poi), `lieu décalé après ${what}`);
    assert.ok(
      near(await shown(root, "__ship"), before.position.point),
      `vaisseau décalé après ${what}`
    );
  };
  await check("ouverture");
  await root.locator("[data-action=zoomIn]").click();
  await root.locator("[data-action=zoomIn]").click();
  await check("zoom");
  const box = await root.locator(".ngn-viewport").boundingBox();
  await p1.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p1.mouse.wheel(0, 300);
  await check("molette");
  // Glisser depuis une zone vide (le centre de la vue peut tomber sur un marqueur).
  const empty = await root.evaluate((el) => {
    const r = el.querySelector(".ngn-viewport").getBoundingClientRect();
    for (let y = r.top + 20; y < r.bottom; y += 15)
      for (let x = r.left + 20; x < r.right; x += 15)
        if (!document.elementFromPoint(x, y)?.closest("[data-marker-id]")) return { x, y };
  });
  await p1.mouse.move(empty.x, empty.y);
  await p1.mouse.down();
  await p1.mouse.move(empty.x + 80, empty.y + 50, { steps: 5 });
  await p1.mouse.up();
  await check("déplacement");
  await p1.evaluate(() =>
    foundry.applications.instances.get("ngn-navigator").setPosition({ width: 700, height: 500 })
  );
  await p1.waitForTimeout(300);
  await check("redimensionnement");
  await root.locator("[data-action=fit]").click();
  await check("ajustement");
  const after = await state(p1);
  assert.equal(after.revision, before.revision, "l'état a changé");
});

await step("Persistance après rechargement", async () => {
  const before = await state(gm);
  for (const page of all) {
    await page.reload();
    await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 90000 });
    await prepare(page);
  }
  for (const page of all) assert.deepEqual(await state(page), before);
  await fab(p1).click();
  await marker(nav(p1), ids.known).waitFor();
  assert.ok(near(await shown(nav(p1), "__ship"), before.position.point));
  assert.equal(await marker(nav(p1), ids.hidden).count(), 0);
  await fab(gm).click();
  await marker(nav(gm), ids.hidden).waitFor();
});

await step("Aucune erreur console", async () => {
  assert.deepEqual(errors, []);
});

await browser.close();
console.log(`\n${results.join("\n")}`);
