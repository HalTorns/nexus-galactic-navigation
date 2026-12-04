// Crée la jonction <User Data>/Data/modules/nexus-galactic-navigation -> dist/ (dist contient module.json à sa racine).
// FOUNDRY_DATA surcharge le chemin du dossier Data. Ne supprime jamais rien.
import { existsSync, lstatSync, mkdirSync, realpathSync, symlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const data = process.env.FOUNDRY_DATA ?? join(process.env.LOCALAPPDATA ?? "", "FoundryVTT", "Data");
const target = resolve("dist");
const link = join(data, "modules", "nexus-galactic-navigation");

if (!existsSync(join(data, "modules"))) {
  console.error(`Dossier introuvable : ${join(data, "modules")} (définir FOUNDRY_DATA)`);
  process.exit(1);
}
mkdirSync(target, { recursive: true });

if (lstatSync(link, { throwIfNoEntry: false })) {
  if (!lstatSync(link).isSymbolicLink()) {
    console.error(`${link} est un vrai dossier : le déplacer ou le supprimer, puis relancer.`);
    process.exit(1);
  }
  const current = existsSync(link) ? realpathSync(link) : "(cible introuvable)";
  if (current.toLowerCase() !== realpathSync(target).toLowerCase()) {
    console.error(`${link} pointe vers ${current}, pas vers ${target}.`);
    console.error(`Supprimer la jonction (rmdir "${link}") puis relancer.`);
    process.exit(1);
  }
  console.log(`Déjà relié : ${link} -> ${target}`);
  process.exit(0);
}
symlinkSync(target, link, "junction");
console.log(`Lien créé : ${link} -> ${target}`);
