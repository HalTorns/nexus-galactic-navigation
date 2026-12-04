// Crée (si besoin) et lance le monde de recette « Galactic Nav - Test » sur le serveur de test.
import { open, URL } from "./p0/fvtt.mjs";

const WORLD = { id: "galactic-nav-test", title: "Galactic Nav - Test", system: "nexus" };
const browser = await open();
const page = await browser.newPage();
await page.goto(`${URL}/setup`);
const result = await page.evaluate(async (world) => {
  const post = async (body) => {
    const res = await fetch("/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    return { status: res.status, text: (await res.text()).slice(0, 300) };
  };
  const post2 = async (body) => {
    const res = await fetch("/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    return { status: res.status, text: (await res.text()).slice(0, 300) };
  };
  const created = await post2({ action: "createWorld", ...world });
  const launched = await post({ action: "launchWorld", world: world.id });
  return { created, launched };
}, WORLD);
console.log(JSON.stringify(result));
await browser.close();
