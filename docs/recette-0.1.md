# Recette 0.1.0

- **Date** : 4 décembre 2026
- **Foundry** : V14 build 14.371, serveur headless `node main.js` sur le port 30001 (Node 24.16)
- **Système** : Nexus 0.5.0
- **Monde** : `galactic-nav-test` (« Galactic Nav - Test ») : Gamemaster (MJ), Joueur1, Joueur2, sans mot de passe
- **Module** : build de production (`npm run build`), lié par `npm run link`
- **Clients** : 3 navigateurs Chromium (Playwright), un par utilisateur, `deviceScaleFactor` 1

## Rejouer la recette

```bash
npm run build && npm run link
# serveur de test lancé sur http://localhost:30001 (voir tools/p0/fvtt.mjs)
node tools/setup-world.mjs   # crée puis lance le monde (une seule fois)
node tools/setup-users.mjs   # Joueur1, Joueur2, module activé (une seule fois)
node tools/recette.mjs       # remet l'état du module à zéro puis déroule la recette
```

## Résultats

Toutes les étapes passent (13/13) :

| Étape | Vérifications |
| --- | --- |
| Bouton flottant | Présent pour les 3 clients ; grisé chez les joueurs (« aucune carte publiée » au survol), le clic n'ouvre rien |
| Éditeur | Nouvelle carte, image `modules/nexus-galactic-navigation/assets/sample/secteur-exemple.webp` choisie avec le sélecteur Foundry, 3 lieux (Connu, Détecté, Masqué) placés au clic, sauvegarde ; positions et dimensions de l'image enregistrées |
| Publication | Placement manuel : rien n'est publié avant confirmation ; position du vaisseau exacte ; bouton actif chez les joueurs |
| Confidentialité joueur | Lieu masqué absent du DOM (ni marqueur, ni nom, ni id) ; détecté affiché « Lieu inconnu », sans nom ni description ; nom du lieu connu visible au survol seulement |
| Sécurité des intentions | Intentions brutes envoyées par le socket depuis un joueur : `depart`, `setLock`, `moveShip`, `finalize` refusés ; demande vers un lieu masqué refusée |
| Demandes | Demande de Joueur1 ; chez Joueur2 le bouton est désactivé et une intention envoyée quand même est refusée par l'autorité |
| Refus MJ | Retour à l'arrêt ; Joueur1 reçoit « Le MJ a refusé la demande de voyage. » |
| Autorisation N0 | Durée 3 031 ms (heure serveur) sur les 3 clients ; arrivée exacte sur le lieu ; positions identiques sur les 3 clients ; carte rouverte automatiquement chez les deux joueurs |
| Départ direct N5 | Arrêt sur la trajectoire entre 10 et 90 % (63,1 % au dernier passage) ; alerte « Voyage interrompu ! » chez les 3 clients ; positions identiques ; Joueur2 ferme sa carte pendant le trajet et OK la rouvre (AC36) |
| Verrouillage | Fenêtres des joueurs fermées, bouton grisé (« navigation verrouillée »), demande brute refusée ; déverrouillage : bouton réactivé |
| Caméra | Zoom (boutons, molette), déplacement, redimensionnement de la fenêtre, ajustement : lieu et vaisseau restent à leurs coordonnées normalisées, état inchangé |
| Persistance | Rechargement des 3 clients : état identique, carte et vaisseau restaurés |
| Console | Aucune erreur (hors avertissements WebGL du rendu logiciel) |

## Captures

| Fichier | Contenu |
| --- | --- |
| [`img/navigateur-joueur.png`](img/navigateur-joueur.png) | Navigation côté joueur, fiche du lieu connu ouverte |
| [`img/mj-demande.png`](img/mj-demande.png) | Vue MJ avec une demande en attente (niveau, autoriser, refuser) |
| [`img/editeur.png`](img/editeur.png) | Éditeur de carte, lieu sélectionné |
| [`img/gestionnaire.png`](img/gestionnaire.png) | Cartes galactiques (gestionnaire) |
| [`img/alerte-interruption.png`](img/alerte-interruption.png) | Alerte « Voyage interrompu ! » chez un joueur |

## Bugs trouvés et corrigés

1. **Voyage bloqué après un redémarrage du serveur.** `game.time.serverTime` est le temps écoulé depuis le
   démarrage du serveur Foundry (mesuré : ~646 000 ms après 10 min), pas une heure absolue. Un voyage enregistré
   juste avant la fermeture du monde gardait un `finishAt` dans le « futur » de la nouvelle horloge et restait
   « en cours » aussi longtemps que l'ancien serveur avait tourné. Correction : un voyage est dû si l'heure est
   passée **ou** si elle est en retard de plus de 10 s sur son départ (horloge remise à zéro), dans la commande
   `finalize` comme dans la boucle de l'autorité. Test unitaire ajouté.

## Écarts et limites constatés

- **Environnement de recette sans GPU** : avec le canevas Foundry en rendu logiciel (SwiftShader), trois clients
  sur la même machine saturent le processeur et les minuteries tournent ~3× trop lentement (20 ticks de 100 ms
  en 6,9 s) ; l'arrivée N0 était vue à ~4,2 s. La recette désactive donc le canevas (réglage client
  `core.noCanvas`) ; l'interface du module n'en dépend pas. Sur un poste normal avec GPU, ce n'est pas attendu.
- **Onglet MJ en arrière-plan** : le navigateur ralentit les minuteries des onglets masqués (~1 s). L'arrivée
  peut alors être annoncée jusqu'à ~1 s plus tard que prévu ; l'animation des joueurs s'arrête bien au point
  prévu en attendant. Non corrigé (pas de mécanisme fiable côté navigateur).
- L'alerte d'interruption s'ouvre au centre de l'écran et peut masquer le vaisseau jusqu'au clic sur OK.
- Recette faite avec un seul MJ : la bascule de MJ actif n'a pas été rejouée dans Foundry.
- Création des mondes : l'action `createWorld` passe par la route `/create` en V14 (et non `/setup`).

## Relecture GPT (gpt-6.2-sol, effort medium, 2 tours)

### Tour 1 (8 points)

| # | Point | Décision |
| --- | --- | --- |
| 1 | Deux MJ en bascule écrivent la même révision : un client ignore la seconde écriture et diverge | **Corrigé** : le store n'ignore que l'écho identique et suit sinon la dernière valeur stockée. La perte de l'une des deux écritures concurrentes reste une limite (un seul MJ prévu) |
| 2 | Le doublon d'une intention déjà refusée peut recréer une demande chez un nouveau MJ actif | **Rejeté** : un joueur peut de toute façon émettre une nouvelle demande légitime ; rejouer un ancien `requestId` ne donne aucun pouvoir de plus |
| 3 | Le marqueur joueur s'arrête au point d'interruption avant la finalisation | **Rejeté** : l'écart est la seule latence d'écriture (~0,1–1 s) ; l'alerte reste la révélation officielle, conformément au principe « arrêt au point prévu » |
| 4 | Glisser du vaisseau sur une carte, traité après la publication d'une autre carte par un second MJ | **Rejeté** : exige deux MJ actifs simultanés et une publication pendant le geste ; hors usage prévu |
| 5 | Redémarrage rapide du serveur : le seuil de 60 s prolonge un trajet | **Corrigé** : seuil ramené à 10 s |
| 6 | Lieu repassé de Connu à Détecté : l'ancien nom reste dans la barre d'état d'une demande en cours | **Corrigé** (fuite d'interface réelle) : libellé public inclus dans la clé de rendu |
| 7 | Éditeurs fermés conservés dans le registre | **Corrigé** : registre purgé à l'ouverture suivante |
| 8 | OK sur l'alerte ne rouvre pas une carte fermée pendant le trajet (AC36) | **Corrigé**, et vérifié par la recette |

### Tour 2 (relecture des corrections + bugs hauts restants)

| # | Point | Décision |
| --- | --- | --- |
| 1 | Deux « Nouvelle carte » partagent l'id `ngn-editor-new` : le second remplace le DOM du premier, brouillon perdu | **Corrigé** : id de fenêtre unique par nouveau brouillon |
| 2 | `requestId` de taille arbitraire conservé dans la mémoire de dédoublonnage de l'autorité | **Corrigé** : intention ignorée si `requestId` n'est pas un identifiant (`isId`, 64 caractères max) |
| 3 | Seuil de 10 s : un recul de plus de 10 s de l'horloge du poste MJ finaliserait un trajet en avance | **Rejeté** : le résultat et le point d'arrêt sont tirés au départ ; une finalisation anticipée ne fait que raccourcir l'animation, alors qu'un trajet bloqué empêche toute navigation |
| 4 | Fermer l'alerte par la croix rouvre aussi la carte | **Rejeté** : fermer l'alerte vaut acquittement, comportement voulu |

Le relecteur confirme les corrections 1 et 6 du tour 1.

## Animation du voyage (retour de HalTorns)

Constat : le vaisseau sautait au lieu de glisser. Deux causes :

1. Avec « réduire les animations » (Windows : effets d'animation désactivés, donc `prefers-reduced-motion`),
   le vaisseau restait au départ puis sautait à l'arrivée. Il glisse désormais toujours ; la préférence ne coupe
   que les effets décoratifs (halo, pulsations, défilement, onde).
2. Foundry applique `transition: all 0.5s` à tous les boutons : les marqueurs traînaient 0,5 s derrière leur
   position. Transition retirée sur les marqueurs.

Changements visuels : accélération et décélération douces (`easeInOutSine`, l'arrêt d'une interruption tombe
pile au moment de la finalisation, sans saut), trajet parcouru en trait plein et reste en pointillés qui
défilent, anneau pulsant sur la destination, traînée et halo derrière le vaisseau, rotation douce vers le cap,
onde rouge à l'arrêt d'un voyage interrompu.

Vérification (recette complète relancée) : position du vaisseau échantillonnée toutes les 50 ms ; N0 : ~40
positions distinctes par client, avance continue sans recul, y compris chez Joueur2 avec animations réduites,
écart final ≤ 0,01 % ; N5 : glissement puis arrêt au point prévu, onde d'impact chez le MJ et Joueur1.
Captures : [`img/voyage-en-cours.png`](img/voyage-en-cours.png), [`img/voyage-impact.png`](img/voyage-impact.png).
Sur ce banc chargé (3 navigateurs sur une machine), une image sautée juste avant la finalisation peut laisser
un petit rattrapage final (toléré jusqu'à 4 % de la carte dans la recette). Pas de relecture GPT pour ce lot.
