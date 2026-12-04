# Nexus Galactic Navigation

Module Foundry V14 autonome (id `nexus-galactic-navigation`). Spec : `docs/NEXUS_GALACTIC_NAVIGATION_SPEC.md`.
Décisions de cadrage (HalTorns, 2026-12-04) : français uniquement, DA Nexus, icônes Font Awesome,
bouton flottant, MJ actif Foundry = seul écrivain, secrets lisibles en F12 acceptés, aucune dépendance
à un autre module ou système.

- Preuve avant commit : `npm run typecheck && npm run lint && npm run format:check && npm test && npm run build`
- `dist/` est le paquet du module ; `npm run link` crée la jonction dans `<User Data>/Data/modules`.
- Méthode : Claude code, Codex (gpt-6.2-sol medium) relit ; recette dans Foundry avec captures.
