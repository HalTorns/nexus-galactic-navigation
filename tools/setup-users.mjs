// Joueur1/Joueur2 (sans mot de passe) et activation du module dans le monde de recette.
import { login, open } from "./p0/fvtt.mjs";

const browser = await open();
const gm = await login(browser, "Gamemaster");
const out = await gm.evaluate(async () => {
  for (const name of ["Joueur1", "Joueur2"])
    if (!game.users.getName(name))
      await User.create({ name, role: 1 /* CONST.USER_ROLES.PLAYER */ });
  const config = game.settings.get("core", "moduleConfiguration");
  const changed = !config["nexus-galactic-navigation"];
  if (changed)
    await game.settings.set("core", "moduleConfiguration", {
      ...config,
      "nexus-galactic-navigation": true
    });
  return { users: game.users.map((u) => `${u.name}:${u.role}`), changed, world: game.world.id };
});
console.log(JSON.stringify(out));
await browser.close();
