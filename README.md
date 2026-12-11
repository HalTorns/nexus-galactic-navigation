# Nexus Galactic Navigation

Module Foundry VTT **V14** autonome : carte spatiale narrative (façon Mass Effect) et navigation
multijoueur du vaisseau commun. JDR « Le Voile ». Spécification : [`docs/NEXUS_GALACTIC_NAVIGATION_SPEC.md`](docs/NEXUS_GALACTIC_NAVIGATION_SPEC.md).

## Utilisation

- **Bouton flottant** (64 px, déplaçable, position mémorisée par client) : ouvre la navigation.
  Joueurs : grisé, avec la raison au survol, si aucune carte n'est publiée ou si la navigation est verrouillée.
  MJ : clic droit pour ouvrir **Cartes galactiques**.
- **Cartes galactiques (MJ)** : créer, éditer, dupliquer, supprimer, publier (placement manuel du vaisseau,
  puis confirmation), dépublier ; nom et logo du vaisseau commun ; verrouillage.
- **Éditeur (MJ)** : image de fond via le sélecteur Foundry, lieux (nom, logo intégré ou image, taille,
  description, illustration, état Masqué / Détecté / Connu), point de départ proposé, aperçu joueur.
  Brouillon local et sauvegarde explicite.
- **Navigation** (~90 % de l'écran) : zoom molette/boutons/`+` `−`, déplacement par glisser ou flèches,
  `C` centre le vaisseau, `0` ajuste. Clic sur un lieu : fiche + « Voyager vers ». Clic sur le vide :
  « Voyager vers ce point ». Le MJ autorise ou refuse avec un niveau N0–N5 (visible ou non), ou part directement.
- **Voyage** : 3 s, synchronisé pour tous ; interruption éventuelle (tirage unique, arrêt entre 10 et 90 %
  du trajet) avec alerte « Voyage interrompu ! ».

Une carte d'exemple est fournie : `modules/nexus-galactic-navigation/assets/sample/secteur-exemple.webp`.

## Développement

```bash
npm ci
npm run dev        # build en watch
npm run link       # jonction <User Data>/Data/modules/nexus-galactic-navigation -> dist/
npm run package    # build/nexus-galactic-navigation-<version>.zip
```

Preuve avant commit : `npm run typecheck && npm run lint && npm run format:check && npm test && npm run build`.

## Architecture

- `src/domain/` : règles pures et testées (types, validation, projection publique, géométrie, danger, commandes).
- `src/foundry/store.ts` : état canonique dans un réglage de monde, écrit par le seul MJ actif.
- `src/services/navigation-service.ts` : autorité (MJ actif Foundry), intentions joueurs par le socket du module,
  finalisation des voyages à l'heure serveur.
- `src/ui/` : fenêtres ApplicationV2 en DOM (navigateur, gestionnaire, éditeur, placement), vue de carte, bouton.

## Limites connues

- **Confidentialité** : aucun stockage Foundry n'est privé (mesuré au P0 de Nexus Ship Command). Les lieux
  masqués, le niveau de danger masqué et le résultat du tirage sont lisibles en console (F12) par un joueur
  déterminé. Ils n'apparaissent jamais dans l'interface joueur ni dans les messages socket. Limite acceptée par le MJ.
- L'image de fond publiée est visible en entier ; les fichiers de la zone publique Foundry ne sont pas secrets.
- Chemins d'images : chemins locaux Foundry uniquement (pas d'URL distante, pas de S3 en 0.1).
- Le dédoublonnage des intentions est en mémoire : il est perdu lors d'un changement de MJ actif
  (un rejeu reste bloqué par l'état du voyage).
- Sans MJ connecté, la carte reste consultable mais aucune demande n'est possible.

## Installation dans Foundry (lien de manifeste)

Dans Foundry VTT : **Add-on Modules › Install Module**, coller dans « Manifest URL » :

```text
https://github.com/HalTorns/nexus-galactic-navigation/releases/latest/download/module.json
```

Publier une version : mettre à jour `version` dans `public/module.json`, puis créer une release GitHub
avec le tag `v<version>`. Le workflow `Release` construit le zip et attache `module.json` et le zip à la release.

## Réglages (Paramètres > Configurer les paramètres > Nexus Galactic Navigation)

| Réglage                                     | Portée      | Défaut                                                               |
| ------------------------------------------- | ----------- | -------------------------------------------------------------------- |
| Langue / Language                           | utilisateur | Automatique (langue de Foundry, anglais si ce n'est pas le français) |
| Afficher le bouton flottant                 | utilisateur | oui                                                                  |
| Taille du bouton flottant (48, 64, 80 px)   | utilisateur | 64 px                                                                |
| Position du bouton flottant : Réinitialiser | utilisateur | bouton                                                               |
| Durée d'un voyage (2 à 10 s)                | monde       | 3 s                                                                  |
| Messages de voyage dans le chat             | monde       | non                                                                  |
| Animations réduites                         | utilisateur | non                                                                  |

## Traduction

Français et anglais : `t("Texte français")` avec `src/i18n/en-strings.json` (le texte français sert de clé).
Les messages renvoyés par le MJ actif (`N_`, erreurs du domaine) sont traduits à l'affichage, chez chaque joueur.
