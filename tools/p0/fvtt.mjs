import { chromium } from "playwright";
export const URL = "http://localhost:30001";
export async function open(headless = true) {
  return chromium.launch({
    headless,
    executablePath:
      process.env.CHROME ??
      "C:/Users/Hal/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe",
    args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
  });
}
// Connexion d'un utilisateur sans mot de passe ; attend game.ready.
export async function login(browser, user, { deviceScaleFactor = 1 } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    deviceScaleFactor
  });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    // Seules les erreurs utiles : pas les avertissements WebGL/SwiftShader.
    if (m.type() === "error" && !/WebGL|GL Driver|GPU/.test(m.text()))
      console.log(`[${user}] error: ${m.text().split(/\r?\n/)[0]}`);
  });
  page.on("pageerror", (e) => console.log(`[${user}] pageerror: ${e.message}`));
  await page.goto(`${URL}/join`);
  await page.waitForSelector('select[name="userId"]');
  const id = await page.evaluate(
    (u) =>
      [...document.querySelectorAll('select[name="userId"] option')].find(
        (o) => o.textContent.trim() === u
      )?.value,
    user
  );
  if (!id) throw new Error(`utilisateur ${user} introuvable`);
  await page.selectOption('select[name="userId"]', id);
  await page.click('button[name="join"]');
  await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 90000 });
  return page;
}
