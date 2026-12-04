# Nexus Galactic Navigation

> Cahier des charges fonctionnel et technique · Version 1.0 · 4 décembre 2026
> Cible : Foundry VTT V14 uniquement · Module autonome · Langue initiale : français

## 0. Instructions de développement

Ce document constitue la référence de développement du module `nexus-galactic-navigation`. Il peut être placé à la racine du dépôt et utilisé comme spécification par Codex.

- Les exigences fonctionnelles exprimées par le MJ sont normatives. Les choix d'architecture, valeurs ergonomiques et cas limites signalés comme **proposition** peuvent être ajustés si nécessaire, sans changer les comportements validés.
- Commencer par P0 : vérifier les API publiques de Foundry V14 dans une instance réelle, surtout l'autorité multijoueur, les permissions documentaires et la confidentialité. Ne pas inventer d'API Foundry ni utiliser une API privée sans justification.
- Développer par incréments testables. Garder la logique métier pure et indépendante de Foundry ; isoler les adaptateurs de persistance, transport et interface.
- Ne pas introduire de dépendance à Nexus Core, Ship Command, Mini Games ou à un système de jeu. Ne pas modifier le canvas, les scènes, les Actors ou la vision native.
- Fournir les sources, le manifeste, le build installable, les tests, la documentation d'installation et les limites constatées. Aucun backend externe obligatoire.

## 1. Vision et périmètre

Nexus Galactic Navigation est une carte spatiale narrative inspirée de la navigation de Mass Effect. Le MJ importe une image 2D vue du dessus, place des points d'intérêt et positionne le vaisseau commun des joueurs. Les joueurs consultent la carte, sélectionnent une destination libre ou un point d'intérêt et demandent un voyage. Le MJ valide le voyage avec un niveau de dangerosité. Le marqueur du vaisseau se déplace de manière synchronisée ; une éventuelle interruption laisse le vaisseau à une position intermédiaire et ouvre une alerte.

La carte n'est pas à l'échelle. Elle ne représente pas nécessairement une galaxie entière : un secteur, un système ou une région du Voile sont également possibles. Le module ne décide jamais de la nature d'un événement RP.

### 1.1 Exigences validées

| Domaine | Comportement |
|---|---|
| Cartes | Plusieurs cartes indépendantes, une seule publiée à la fois |
| Fond | Image choisie/importée par le MJ, aucune orbite automatique |
| Édition | Placement libre par glisser-déposer |
| Points d'intérêt | Génériques, sans type ni catégorie |
| Découverte | Masqué, détecté, connu ; modification manuelle par le MJ |
| Vaisseau | Un seul vaisseau commun, distinct des POI, nom et logo personnalisables |
| Publication | MJ uniquement ; placement manuel du vaisseau à chaque changement de carte |
| Voyage | Destination libre ou POI, un seul trajet/demande à la fois |
| Validation | Tous les joueurs peuvent demander ; MJ valide ou refuse, départ direct pour le MJ |
| Animation | 3 secondes sur un trajet non interrompu, rotation du logo vers la destination |
| Danger | N0 à N5, sélection à chaque départ, visibilité facultative |
| Interruption | Tirage unique par trajet, arrêt aléatoire sur le trajet, alerte rouge |
| Après incident | Aucun état de reprise ; nouvelle demande et nouveau tirage possibles |
| Verrouillage | Facultatif, décidé par le MJ ; bloque la consultation et ferme les fenêtres joueurs |
| Arrivée | Carte maintenue ouverte, aucune conséquence automatique |
| Fenêtre | Environ 90 % de l'espace Foundry, redimensionnable |
| Navigation | Zoom, déplacement libre, centrer sur le vaisseau |
| Sons | Aucun |
| Historique | Aucun |
| Import/export JSON | Aucun |
| Ressources, scènes et autres modules | Aucun lien |

### 1.2 Hors périmètre

Pas de simulation astronomique, calcul orbital, distances réelles, routes imposées, collisions, hiérarchie galaxie/système, carte procédurale, 3D, gestion de carburant, durée RP, combats, ennemis autonomes, génération de rencontres, déplacement de tokens Foundry, activation de scène, historique ou reprise automatique de voyage. Pas de classification des POI. Les vaisseaux ennemis et alliés sont de simples POI modifiables par le MJ.

## 2. Interfaces et parcours

### 2.1 Accès global

- Bouton « Navigation galactique » dans un emplacement global de l'interface Foundry, disponible indépendamment de la scène et du système. Choisir le point d'intégration public V14 après P0.
- Les joueurs voient le bouton mais ne peuvent pas l'activer si aucune carte n'est publiée ou si l'accès est verrouillé. Afficher la raison via tooltip et libellé accessible.
- Le MJ conserve l'accès aux outils et à la carte même verrouillée. Entrée « Cartes galactiques » réservée au MJ.
- L'ouverture manuelle n'entraîne pas de déplacement. Une seule fenêtre Navigator par client.

### 2.2 Galaxy Manager (MJ)

Liste simple avec aperçu, nom, indication de carte active et commandes créer, éditer, dupliquer, supprimer, publier. Aucune catégorie ni recherche obligatoire.

Création : nom, fond, point initial facultativement placé dès l'éditeur (à renseigner avant publication), sauvegarde. Duplication : nouveau nom et identifiants ; copie du fond et des POI, y compris états de découverte ; aucune publication ni demande/voyage hérité. Suppression : confirmation ; proposition : empêcher la suppression de la carte active tant qu'elle n'a pas été dépubliée. Dépublication : désactive le bouton et ferme les fenêtres joueurs. Les fichiers sources ne sont jamais effacés par la suppression d'une carte.

Publication/changement : choisir la carte, ouvrir une prévisualisation privée de placement du vaisseau ; le MJ clique sur un point ou glisse le marqueur puis confirme. Ne jamais restaurer automatiquement une ancienne position. Le point de départ sert uniquement de repère proposé à l'éditeur, pas de placement automatique. La publication et la nouvelle position sont validées ensemble. Annuler laisse l'ancienne carte et sa position intactes. Si la navigation est verrouillée, la nouvelle carte reste verrouillée jusqu'à action du MJ (**proposition**).

### 2.3 Galaxy Editor (MJ)

- Afficher l'image dans son rapport largeur/hauteur naturel, sans déformation ; fond neutre en dehors de l'image.
- Outils sélectionner, ajouter POI, déplacer POI, placer le point initial, supprimer POI, zoom, pan, recentrer.
- Formulaire POI : nom, logo (icône intégrée ou image), taille, description, illustration, état de découverte, position. Pas de champ type, catégorie ou notes privées.
- Ajouter un POI à une position choisie ; permettre de déplacer librement, même près des bords. Pas de grille ni snapping obligatoire.
- Aperçu MJ de la visibilité joueurs, sans modifier la publication. Le MJ voit tous les POI avec leur état, y compris les masqués ; ils ne sont pas transmis aux clients joueurs.
- Sélecteur de fichiers natif Foundry pour les images. Les logos intégrés proviennent d'une liste locale et redistribuable. Ne pas accepter du HTML, SVG injecté ou code arbitraire.
- Configurer le vaisseau commun : nom et logo uniquement (réglages globaux du monde, pas un POI). Taille et orientation de base sont des conventions d'affichage, pas de nouvelles propriétés à configurer en V1.
- Sur la carte active, permettre au MJ de glisser les POI et le vaisseau. Une modification de position n'est pas un voyage et ne déclenche pas d'animation, de danger ni d'événement.
- Proposition : brouillon d'édition local avec sauvegarde explicite ; confirmation avant abandon des modifications. Sur une carte active, les modifications sauvegardées sont publiées en temps réel.

### 2.4 Galaxy Navigator (joueurs et MJ)

Fenêtre ApplicationV2 d'environ 90 % de la largeur et de la hauteur utiles, redimensionnable, limitée au viewport. Préserver la sélection et la caméra locale lors des mises à jour réseau ; chaque client peut zoomer et déplacer sa propre vue indépendamment.

```text
┌──────────────── NEXUS / NAVIGATION GALACTIQUE ────────────────┐
│ Secteur Hélios             [Centrer] [−] [+]        [Fermer]  │
├───────────────────────────────────────┬─────────────────────┤
│                                       │ [Illustration]      │
│  image spatiale                      │ Nom du lieu         │
│       ○ POI       ◇ POI détecté       │ Description         │
│                                       │                     │
│  ▲ vaisseau      ········ × cible     │ [Voyager vers]      │
│                                       │                     │
├───────────────────────────────────────┴─────────────────────┤
│ État navigation / demande / voyage                         │
└─────────────────────────────────────────────────────────────┘
```

La fiche latérale peut se replier lorsqu'aucun point n'est sélectionné. Les noms des POI ne sont affichés sur la carte qu'au survol (ou focus clavier). Les marqueurs sont cliquables ; les images sont contenues sans déformation. Le vaisseau est visuellement distinct, au-dessus des POI. Son nom est accessible au survol.

Un clic sur un POI ouvre sa fiche, avec bouton « Voyager vers ». Un clic sur l'espace vide positionne un marqueur temporaire local et affiche « Voyager vers ce point ». Aucune demande automatique au simple clic. Cliquer ailleurs remplace la sélection. Cliquer sur le vaisseau permet de le sélectionner/recentrer, pas de voyager sur soi-même (**proposition**).

Zoom autour du pointeur, pan par glisser sur le fond, boutons +/− et centrer sur le vaisseau. Ne pas confondre clic de destination et glissement de la carte. Prévoir commandes clavier et zoom borné ; proposition : ajustement initial à l'image, plage 0,5× à 5× relative à cet ajustement. Les icônes gardent une taille écran lisible, indépendamment du zoom ; leurs ancres suivent l'image.

Le MJ dispose en plus des commandes de verrouillage, édition, déplacement manuel du vaisseau, gestion des POI et départ direct. Le MJ peut consulter les informations complètes, même pour un lieu détecté ou masqué.

## 3. Points d'intérêt et confidentialité

### 3.1 États définitifs

| État | Marqueur | Nom au survol / fiche | Description | Illustration de fiche | Voyage |
|---|---|---|---|---|---|
| `hidden` — Masqué | Aucun | Aucun | Non | Non | Pas en tant que POI |
| `detected` — Détecté | Logo configuré visible | « Lieu inconnu » | Non | Non | Oui |
| `known` — Connu | Logo configuré visible | Nom réel | Oui | Oui si configurée | Oui |

L'illustration du lieu connu est retenue conformément au choix antérieur de grande illustration dans la fiche. Pour un lieu détecté, utiliser le logo configuré, pas obligatoirement un pictogramme générique. Le MJ est responsable de choisir un logo qui ne révèle pas trop d'informations. Un lieu masqué peut être atteint par hasard via un clic sur les mêmes coordonnées : le module ne le révèle pas pour autant. Aucun état de découverte n'évolue automatiquement lors d'un voyage, d'un survol, d'une arrivée ou d'un incident.

### 3.2 Projection publique

Ne pas envoyer les POI masqués, leur identifiant, position, logo, description ou chemin d'image aux joueurs. Ne pas envoyer les noms, descriptions ou illustrations des lieux détectés. Ne pas se contenter d'un `display:none`, d'un filtre après réception ou d'une propriété `isGM` dans le template. Utiliser une projection publique construite par l'autorité MJ avant transmission et avant stockage public.

La carte de fond publiée est visible dans son intégralité : si le MJ dessine un secret sur l'image elle-même, le module ne peut pas le masquer. De même, les fichiers de la zone publique Foundry ne sont pas un stockage secret ; éviter les noms de fichiers révélateurs et ne pas diffuser les références privées. Une personne ayant déjà vu une information ne peut pas l'oublier si le MJ la masque ensuite. Limites à documenter.

## 4. Voyages : règles fonctionnelles

### 4.1 Demande et validation

1. Un joueur choisit un POI visible (détecté/connu) ou un point libre dans l'image.
2. Il clique sur « Voyager vers ». Le module transmet une intention à l'autorité de la session.
3. L'autorité vérifie carte active, accès déverrouillé, état disponible, utilisateur connecté autorisé, coordonnées finies et dans les bornes, POI encore visible, destination différente du départ. Le point POI est résolu côté autorité ; ne pas faire confiance aux coordonnées fournies pour un POI.
4. La première demande acceptée devient la seule demande en attente. Les suivantes sont refusées sans remplacer la première. Afficher un statut commun ; les boutons de voyage sont indisponibles jusqu'à résolution.
5. Le MJ voit le demandeur, le départ, la destination (nom ou coordonnées), choisit N0–N5 et visibilité du risque, puis autorise ou refuse. Proposition : N0 par défaut, risque masqué par défaut ; le niveau est explicite à chaque départ.
6. Refuser libère la demande, notifie le demandeur, ne déplace rien. Aucun tirage.
7. Autoriser vérifie de nouveau le contexte et fige les coordonnées de départ et de destination. L'autorité décide seule du résultat et démarre le voyage.
8. Pour un départ MJ, utiliser le même flux sans demande joueur préalable : destination, niveau, visibilité, lancer. Pas de voyage simultané. Même règles d'animation et de risque.

Proposition : le demandeur peut annuler une demande encore en attente ; le MJ peut aussi l'annuler. Une demande devient caduque lors d'un changement de carte, verrouillage, déplacement manuel du vaisseau ou disparition du POI. Si le POI a été déplacé depuis la demande, demander une nouvelle validation explicite ou invalider la demande plutôt que partir vers une destination inattendue. Pas d'historique.

### 4.2 Dangerosité

| Niveau | Chance de voyage sans interruption | Chance d'interruption |
|---|---:|---:|
| N0 | 100 % | 0 % |
| N1 | 80 % | 20 % |
| N2 | 60 % | 40 % |
| N3 | 40 % | 60 % |
| N4 | 20 % | 80 % |
| N5 | 0 % | 100 % |

Le niveau est associé au voyage, non à la carte, au POI ou au vaisseau. Le MJ force une interruption par N5, ou garantit l'arrivée par N0. Pas de commandes supplémentaires pour modifier un trajet de 3 secondes en cours. Aucun tirage périodique ni dépendance à la distance. Aucun bonus ou modificateur de système de jeu.

L'autorité effectue exactement un tirage de résultat par voyage autorisé, puis un tirage indépendant pour la position intermédiaire uniquement si interruption. Les niveaux N0/N5 doivent être garantis même aux bornes du générateur. Le niveau et la probabilité sont visibles pour les joueurs uniquement si le MJ active la case dédiée. Ne jamais exposer le résultat du tirage avant l'événement ni le point d'arrêt prévu. Le risque visible peut être indiqué dès le départ et pendant le trajet ; aucun risque affiché hors voyage.

### 4.3 Animation synchronisée

- Au départ, ouvrir automatiquement la même carte chez tous les joueurs connectés, et le MJ si nécessaire. Les joueurs peuvent consulter la carte et pan/zoom sans influencer le trajet.
- Durée nominale fixe `TRAVEL_DURATION_MS = 3000`, quelle que soit la distance. Mouvement rectiligne et continu du marqueur, trajectoire visuelle facultative. Pas de transition de scène.
- Orienter le logo vers la destination au départ et pendant le déplacement. Convention par défaut : icône pointant vers le haut à 0° ; prendre en compte le rapport largeur/hauteur de l'image pour calculer l'angle.
- À l'arrivée, enregistrer exactement la destination ; laisser la carte ouverte. Pas de révélation automatique du POI. En cas d'incident, stopper au moment prévu, conserver la position intermédiaire et afficher l'alerte.
- Les clients ne déclenchent pas eux-mêmes la finalisation à la fin de leur animation ; seule l'autorité MJ valide et publie le résultat. Éviter les sauts dus aux variations de latence.
- Pas de mise en pause, accélération ni commande d'interruption manuelle pendant les 3 secondes. Le MJ peut repositionner le vaisseau une fois le trajet terminé (**proposition** : bloquer le drag pendant l'animation pour éviter les conflits).

### 4.4 Interruption et verrouillage

Lors d'une interruption : position exacte intermédiaire persistée, voyage terminé, demande libérée. Afficher à tous les joueurs une boîte de dialogue « Voyage interrompu ! », pictogramme warning rouge, bouton OK. Aucun son, aucune conséquence mécanique, aucun texte de rencontre généré. OK ferme seulement l'alerte et ramène à la carte. Les joueurs peuvent fermer cette carte ou demander un nouveau voyage à partir de la nouvelle position si le MJ n'a pas verrouillé l'accès.

Le MJ décide s'il faut verrouiller la navigation : fermeture immédiate des fenêtres joueurs, bouton visible désactivé, aucune nouvelle demande. Le MJ conserve sa vue. Déverrouiller réactive le bouton, sans rouvrir automatiquement la carte ni reprendre le trajet. Si une alerte est ouverte au verrouillage, proposition : la laisser acquitter puis retourner à Foundry sans rouvrir la carte. Si l'alerte est reçue après un verrouillage, même comportement.

Une interruption n'est donc jamais un voyage suspendu. Un nouveau voyage peut être interrompu à nouveau, sans limite. Le MJ peut traiter l'événement sur la carte ou dans une scène classique, sans liaison technique.

## 5. Modèle de données TypeScript

Schémas indicatifs, à traduire en types et validation runtime. Identifiants stables, données JSON sérialisables, références par ID. Ne pas dupliquer le vaisseau dans les POI.

```ts
type Id = string;
type Point = Readonly<{ x: number; y: number }>; // normalisés [0,1]
type Discovery = 'hidden' | 'detected' | 'known';
type Danger = 0 | 1 | 2 | 3 | 4 | 5;
type Logo = { kind: 'builtin'; key: string } | { kind: 'image'; path: string };

interface PointOfInterest {
  id: Id;
  name: string;
  logo: Logo;
  markerSize: number; // px de référence, bornés
  position: Point;
  description: string; // texte brut en V1
  illustration: string | null;
  discovery: Discovery;
}
interface GalacticMap {
  id: Id;
  name: string;
  background: string;
  defaultPosition: Point;
  pois: PointOfInterest[];
  revision: number;
}
interface PlayerShip {
  name: string;
  logo: Logo;
}
interface ShipPosition {
  mapId: Id;
  point: Point;
  headingDeg: number;
}
type Destination = { kind: 'poi'; poiId: Id } | { kind: 'point'; point: Point };
interface TravelRequest {
  id: Id;
  mapId: Id;
  requesterId: Id;
  origin: Point;
  destination: Destination;
  resolvedDestination: Point;
  createdAt: number;
  mapRevision: number;
}
interface TravelPublic {
  id: Id;
  mapId: Id;
  origin: Point;
  destination: Point;
  startedAt: number;
  durationMs: 3000;
  headingDeg: number;
  visibleDanger: Danger | null;
}
interface TravelPrivate extends TravelPublic {
  danger: Danger;
  outcome: 'arrived' | 'interrupted';
  stopFraction: number; // 1 si arrivée, strictement entre 0 et 1 sinon
  finishAt: number;
}
type Phase = 'idle' | 'pending' | 'travelling';
interface PrivateState {
  schemaVersion: number;
  revision: number;
  maps: GalacticMap[];
  activeMapId: Id | null;
  locked: boolean;
  ship: PlayerShip;
  position: ShipPosition | null;
  phase: Phase;
  pending: TravelRequest | null;
  travel: TravelPrivate | null;
  authorityEpoch: string;
}
type PublicPoi =
  | { id: Id; discovery: 'detected'; logo: Logo; markerSize: number; position: Point }
  | { id: Id; discovery: 'known'; logo: Logo; markerSize: number; position: Point;
      name: string; description: string; illustration: string | null };
interface PublicState {
  revision: number;
  activeMap: { id: Id; name: string; background: string; pois: PublicPoi[] } | null;
  locked: boolean;
  ship: PlayerShip;
  position: ShipPosition | null;
  phase: Phase;
  pending: { id: Id; requesterId: Id; destinationLabel: string } | null;
  travel: TravelPublic | null;
}
```

Les champs d'animation ou de transport ne font pas partie de la personnalisation du vaisseau. Le vaisseau n'a qu'une position courante et un nom/logo global ; pas de dernière position automatiquement restaurée par carte. Les cartes ont une position initiale configurée mais chaque publication demande un placement manuel.

Propositions : taille POI 16–128 px, défaut 40 px ; nom 1–120 caractères ; description texte brut avec limite raisonnable (ex. 8 000 caractères) ; limites configurées dans le code, erreurs explicites. Aucune URL distante arbitraire en V1 : chemins de fichiers sélectionnés via Foundry et icônes locales autorisées. Si nécessaire, gérer les sources S3 de Foundry après validation. Aucun asset propriétaire Mass Effect distribué.

## 6. Coordonnées et rendu

### 6.1 Transformations

Pour une image de dimensions natives `W × H`, `point.x * W` et `point.y * H` donnent les coordonnées image. Appliquer le même transform de caméra à l'image, aux ancres de POI, au marqueur, à la trajectoire et à la destination. Si les icônes gardent une taille écran constante, calculer leur centre dans l'espace écran et dessiner une couche non mise à l'échelle. Ne pas utiliser les pixels de la fenêtre comme coordonnées persistantes.

```ts
function interpolate(a: Point, b: Point, t: number): Point {
  const p = Math.min(1, Math.max(0, t));
  return { x: a.x + (b.x-a.x)*p, y: a.y + (b.y-a.y)*p };
}
function heading(a: Point, b: Point, w: number, h: number): number {
  return (Math.atan2((b.x-a.x)*w, -(b.y-a.y)*h)*180/Math.PI+360)%360;
}
```

Convertir le pointeur écran → coordonnées image via la transformation inverse (DOMMatrix ou équivalent), puis normaliser. Un clic hors image n'est pas une destination ; un drag de marqueur hors image est borné. Préserver le ratio. Tester image panoramique, carrée, verticale, resize, zoom et DPR élevé.

### 6.2 Résolution du risque

```ts
function resolveTravel(danger: Danger, random: () => number) {
  const risk = danger / 5;
  const interrupted = danger === 5 || (danger !== 0 && random() < risk);
  // Proposition : éviter les arrêts confondus avec le départ ou l'arrivée.
  const stopFraction = interrupted ? 0.1 + random() * 0.8 : 1;
  return { interrupted, stopFraction, elapsedMs: 3000 * stopFraction };
}
```

La plage 10–90 % est une proposition ergonomique ; le tirage est uniforme dans cette plage. Elle ne change pas la probabilité d'incident. L'aléatoire est injectable pour les tests. Pour N0 et N5, résultat déterministe ; inutile de consommer un tirage de probabilité à ces bornes. Un événement forcé par N5 reste aléatoire quant à son emplacement.

## 7. Cycle de vie et invariants

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Pending: demande joueur acceptée
  Pending --> Idle: refus / annulation / invalidation
  Pending --> Travelling: validation MJ
  Idle --> Travelling: départ direct MJ
  Travelling --> Idle: arrivée / interruption
```

Le verrouillage d'accès est orthogonal au cycle de voyage. L'alerte est un événement d'interface, pas une phase persistante de voyage. Ne jamais créer un état `paused`, `resume` ou `encounterActive` qui empêcherait le prochain départ sans décision du MJ.

Invariants :
- Une seule carte publiée, une position du vaisseau associée à cette carte.
- Une seule demande ou un seul voyage, jamais les deux.
- `pending` uniquement si phase pending ; `travel` uniquement si travelling.
- Un voyage finalisé est appliqué une fois, même si plusieurs messages arrivent.
- La position est dans [0,1]² et sur la carte active ; aucune coordonnée non finie.
- Un accès verrouillé refuse toute nouvelle intention joueur, même envoyée hors interface.
- Les commandes MJ sont contrôlées par les permissions ; pas de changement arbitraire du résultat par un client joueur.
- Les POI masqués ne figurent jamais dans la projection joueur.

Proposition pour les opérations concurrentes : empêcher changement de carte, dépublication, suppression, déplacement du vaisseau et édition structurelle pendant les 3 secondes du trajet. Le verrouillage peut être demandé pendant le trajet : il ferme les fenêtres joueurs et le trajet termine normalement, sans nouvelle ouverture forcée. Un départ direct MJ depuis une carte verrouillée est autorisé, mais ne force pas l'ouverture des fenêtres joueurs tant que le verrouillage demeure ; proposition de priorité du verrouillage à tester avec le MJ.

## 8. Multijoueur, autorité et persistance

### 8.1 Autorité

La session utilise une autorité unique parmi les MJ connectés. La logique métier est centralisée sur ce client ; les joueurs envoient des intentions et reçoivent des projections publiques. Le transport ne doit pas être considéré comme authentifié simplement parce qu'un message contient `userId` ou `isGM`. Le prototypage doit déterminer quelles métadonnées et garanties sont réellement fournies par V14.

Proposition de stockage : JournalEntry réservé aux MJ, ownership NONE pour les joueurs, contenant les données privées sous des flags versionnés ; document/projection publique séparée en lecture joueur, sans secret. World Settings réservés aux paramètres non sensibles ou préférences locales. **Ne pas stocker toute la bibliothèque privée dans un World Setting transmis aux joueurs.** Vérifier les données réellement disponibles dans les clients joueurs via outils développeur et messages socket.

Les mises à jour canoniques sont faites via API documentaire avec permissions serveur. Pour les demandes joueurs, privilégier un mécanisme d'intention dont l'auteur est authentifié par Foundry, ou un document dédié à propriété limitée par joueur et vérification de l'auteur par l'autorité. Ne pas donner de permission d'écriture sur l'état canonique à un joueur. Les notifications socket éventuelles ne sont que des signaux de rafraîchissement et ne remplacent pas les documents fiables. Si l'authentification fiable des intentions n'est pas réalisable avec les API publiques, documenter la limite et faire valider l'alternative avant livraison ; ne pas prétendre avoir une sécurité serveur personnalisée.

Le choix exact du document public et du canal d'intentions dépend du prototype P0. Aucune donnée privée dans un broadcast, même si les destinataires sont filtrés côté client. Les messages transportant des résultats ne contiennent ni niveau secret ni point d'arrêt anticipé. Les identifiants et révisions sont validés.

### 8.2 Synchronisation

- État canonique avec révision monotone, epoch de l'autorité et identifiants de demande/voyage. Sérialiser les mutations et dédupliquer les intentions.
- Les clients reçoivent des snapshots publics et n'appliquent pas une ancienne révision par-dessus une nouvelle.
- Envoyer le départ avec temps de référence commun, durée nominale, origine, destination et orientation ; animer localement via `requestAnimationFrame`. Estimer le décalage d'horloge avec une API publique V14 vérifiée ou un mécanisme de synchronisation adapté. Pas de diffusion de chaque frame.
- Lors d'un incident, envoyer l'arrêt au moment prévu ; corriger le marqueur vers la position officielle sans prolonger le voyage. La latence peut entraîner un léger dépassement visuel avant correction ; documenter cette limite plutôt que diffuser à l'avance le secret de l'interruption. Les positions finales doivent être identiques sur tous les clients.
- Un client qui rejoint pendant le trajet récupère la projection courante, ouvre la carte si autorisé et rejoint l'animation au bon avancement. Un client qui rejoint après le trajet voit la dernière position, pas une ancienne animation.
- Les clients spectateurs peuvent fermer la carte manuellement. Aucun changement de scène ni d'interface hors de la fenêtre du module.
- L'alerte de résultat est éphémère et dédupliquée par ID de voyage. Elle n'est pas un historique. Proposition : un joueur déconnecté au moment de l'incident ne reçoit pas de notification historique à sa reconnexion, mais voit la position actuelle.

### 8.3 Déconnexion et récupération

Si aucun MJ n'est connecté, refuser les nouvelles demandes avec un message explicite ; la carte publiée peut rester consultable si déverrouillée. Ne pas autoriser les clients à auto-valider un départ. En cas de perte du MJ pendant une demande, un nouveau MJ élu reprend la demande ou l'invalide explicitement. Pendant un trajet, conserver le résultat privé déjà tiré et l'heure de fin dans l'état persistant transitoire : le nouveau MJ finalise le même voyage sans nouveau tirage, y compris après redémarrage. Si aucune autorité ne reprend, afficher état indisponible et ne pas simuler un résultat définitif.

Proposition d'élection : un seul MJ actif désigné par une règle déterministe stable (par ex. identifiant trié) et relecture de l'état avant prise d'autorité. Tester multi-MJ, changement d'autorité, courses et écritures obsolètes. Les API documentaires ne garantissent pas nécessairement un compare-and-swap ; ne pas promettre une transaction distribuée non disponible. Si besoin, restreindre les commandes à un MJ directeur explicite et arrêter les mutations en cas d'incertitude d'autorité.

Publication publique et privée doivent être cohérentes. Si les écritures sont distinctes, écrire l'état privé en premier, publier ensuite sa projection ; une reprise reconstruit la projection depuis la dernière révision canonique. Ne jamais reconstituer du privé depuis le public.

### 8.4 Persistance et migrations

Conserver cartes, POI, vaisseau, publication, verrouillage, position et demande/trajet transitoires si présents. Après finalisation effacer les détails de la demande/voyage ; aucun journal de déplacements ni historique statistique. `schemaVersion` et migrations testées pour les mises à jour. Pas d'import/export utilisateur en V1. La fermeture du navigateur ne doit pas supprimer les cartes ou la position.

## 9. Direction artistique

Charte commune Nexus, sobre, technique, sombre et turquoise. Le fond est fourni par le MJ ; l'UI n'impose ni étoiles ni orbites dessinées. Vue 2D du dessus. Pas de lueurs excessives ni d'effets magiques pour le Voile.

| Token CSS (proposition) | Valeur | Usage |
|---|---|---|
| `--ngn-bg` | `#0B141E` | Fenêtres |
| `--ngn-panel` | `#13232E` | Panneaux |
| `--ngn-line` | `#30424E` | Bordures |
| `--ngn-accent` | `#62C6CD` | Marqueurs / actions |
| `--ngn-text` | `#D9E7ED` | Texte |
| `--ngn-muted` | `#9BB0BE` | Métadonnées |
| `--ngn-warning` | `#EFAC63` | Demandes / avertissements |
| `--ngn-danger` | `#EF7777` | Alerte interruption |

Typographie système lisible, chiffres tabulaires si utiles, icônes à trait fin. Prévoir focus visible, contrastes, boutons et champs avec libellés, état lisible sans couleur. Respecter `prefers-reduced-motion` : proposition, présenter le trajet par un indicateur discret et mise à jour finale au même délai au lieu d'imposer un mouvement continu. Aucun son.

## 10. Architecture du dépôt (proposition)

```text
nexus-galactic-navigation/
  module.json
  package.json
  tsconfig.json
  vite.config.ts
  vitest.config.ts
  src/
    main.ts
    domain/
      types.ts
      validation.ts
      projection.ts
      geometry.ts
      danger.ts
      travel-state.ts
    services/
      map-service.ts
      travel-service.ts
      authority-service.ts
      publication-service.ts
    foundry/
      lifecycle.ts
      document-store.ts
      transport.ts
      permissions.ts
      file-picker.ts
      controls.ts
    ui/
      galaxy-manager.ts
      galaxy-editor.ts
      galaxy-navigator.ts
      travel-approval.ts
      interruption-dialog.ts
      map-viewport.ts
      marker-layer.ts
    styles/nexus.css
  templates/
  lang/fr.json
  lang/en.json
  assets/icons/
  tests/unit/
  tests/integration/
  docs/
  README.md
```

TypeScript strict, Vite, Vitest, ApplicationV2 et HandlebarsApplicationMixin, CSS isolé sous une classe module, SVG ou HTML pour les marqueurs et trajectoires, DOM pour le viewport. Aucun moteur de carte géographique (Leaflet, Mapbox), WebGL ou bibliothèque de jeu nécessaire en V1. Dépendances de build permises, pas de dépendance obligatoire à un autre module Foundry. Anglais de localisation proposé en complément du français, pas un prérequis fonctionnel initial.

Manifest indicatif, chemins à faire correspondre au build :

```json
{
  "id": "nexus-galactic-navigation",
  "title": "Nexus Galactic Navigation",
  "description": "Carte spatiale narrative et navigation multijoueur.",
  "version": "0.1.0",
  "compatibility": { "minimum": "14", "verified": "14", "maximum": "14" },
  "esmodules": ["dist/main.js"],
  "styles": ["dist/nexus.css"],
  "languages": [{ "lang": "fr", "name": "Français", "path": "lang/fr.json" }],
  "socket": true
}
```

Vérifier le manifeste exact et le champ socket avant packaging ; ne conserver ce dernier que si le transport en a besoin. Aucun `relationships.requires`. Pas de lien de distribution fictif ; ajouter manifest/download une fois le dépôt publié. Scripts proposés : `dev`, `build`, `typecheck`, `test`, `package`. Build reproductible, assets locaux inclus, licences des icônes conservées.

## 11. Roadmap de développement

| Phase | Livrable | Condition de passage |
|---|---|---|
| P0 — Prototypes | ApplicationV2, bouton global, FilePicker, documents privés/publics, intentions authentifiables, synchronisation à deux clients | Vérifier les permissions et l'absence de fuite avec un vrai compte joueur ; consigner les limites réseau |
| P1 — Foundation | Dépôt, build, types, validation, persistance, migrations, charte | Build installable sur V14, tests unitaires verts |
| P2 — Galaxy Manager | CRUD des cartes, duplication, placement initial, publication et vaisseau global | Les cartes et la position survivent à un rechargement |
| P3 — Editor & Navigator | Image, POI, trois états, logo, taille, sélection, zoom, pan et centrage | Les coordonnées sont stables à toute taille de fenêtre ; projection publique filtrée |
| P4 — Travel Engine | Demandes, refus, autorisation, départ MJ, animation, position finale | Deux joueurs et un MJ voient le même trajet ; une seule demande acceptée |
| P5 — Encounters | Risques, arrêt intermédiaire, alerte, verrouillage | N0 et N5 déterministes, aucun voyage suspendu, position intermédiaire persistée |
| P6 — Release 1.0 | Reconnexions, multi-MJ, accessibilité, performances, documentation et distribution | Tous les critères d'acceptation et tests de sécurité fonctionnels validés |

## 12. Critères d'acceptation

Exécuter les vérifications dans une instance Foundry V14 avec au moins deux comptes joueurs réels et un compte MJ. Vérifier également l'indépendance du système de jeu dans deux mondes de systèmes différents.

### Bibliothèque et publication

- AC01 — Le module s'installe sans autre module ni système imposé.
- AC02 — Le gestionnaire n'est accessible qu'au MJ.
- AC03 — Créer et renommer une carte ; importer son image avec le sélecteur Foundry.
- AC04 — Dupliquer une carte sans changer l'original, avec des ID distincts.
- AC05 — Supprimer une carte inactive après confirmation sans supprimer l'image partagée.
- AC06 — Une seule carte publiée à la fois ; aucune carte inactive dans l'interface joueur.
- AC07 — Chaque changement de carte exige un placement manuel du vaisseau ; annuler préserve l'état précédent.
- AC08 — Dépublication ferme les fenêtres joueurs et désactive leur bouton.
- AC09 — Cartes, vaisseau, publication et position persistent après rechargement du monde.

### Éditeur et confidentialité

- AC10 — Ajouter, modifier, déplacer et supprimer un POI générique sans type imposé.
- AC11 — Choisir un logo intégré ou une image importée ; régler la taille individuellement.
- AC12 — Masqué : le POI n'apparaît ni dans l'interface ni dans les données reçues par un joueur.
- AC13 — Détecté : logo et « Lieu inconnu » uniquement ; aucun nom réel, description ou chemin d'illustration transmis.
- AC14 — Connu : logo, nom, description et illustration configurée visibles dans la fiche.
- AC15 — Le MJ peut modifier les trois états manuellement ; l'arrivée ne les change pas.
- AC16 — Les joueurs ne peuvent pas accéder aux cartes ou données privées via les documents du module.
- AC17 — Le vaisseau commun reste distinct des POI, avec nom et logo personnalisables ; un vaisseau ennemi est un POI normal.
- AC18 — Le MJ peut repositionner manuellement vaisseau et POI sans déclencher de voyage.

### Navigation et voyage

- AC19 — Le bouton joueur est global et indépendant de la scène ; la fenêtre couvre environ 90 % et reste redimensionnable.
- AC20 — Le ratio de l'image est conservé ; zoom, pan, recentrage et resize ne modifient pas les coordonnées enregistrées.
- AC21 — Les noms ne s'affichent qu'au survol ou focus ; cliquer sur un POI ouvre sa fiche.
- AC22 — Cliquer sur l'espace vide place un marqueur local et n'envoie rien avant confirmation « Voyager vers ».
- AC23 — Un lieu détecté est une destination valide ; un lieu masqué ne peut être demandé comme POI.
- AC24 — Tous les joueurs autorisés par l'accès global peuvent demander un voyage ; une seule demande en attente même avec deux clics simultanés.
- AC25 — Le refus MJ ne change pas la position et libère la demande.
- AC26 — Le MJ choisit le niveau N0–N5 et sa visibilité au moment de la validation.
- AC27 — Le MJ peut partir directement sans demande préalable, avec le même moteur de risque.
- AC28 — Tous les joueurs connectés et non bloqués voient leur carte s'ouvrir automatiquement au départ.
- AC29 — Le marqueur tourne vers sa destination et se déplace en 3 secondes hors interruption, quelle que soit la distance.
- AC30 — Les positions finales sont identiques sur tous les clients ; aucune mise à jour de la scène Foundry.
- AC31 — L'arrivée laisse la carte ouverte ; aucune ressource consommée ni révélation automatique.

### Risques, incidents et verrouillage

- AC32 — N0 garantit l'arrivée ; N5 garantit une interruption ; les niveaux intermédiaires suivent les probabilités fixées.
- AC33 — Le risque masqué et le point d'arrêt futur ne sont pas transmis aux clients joueurs.
- AC34 — L'interruption se produit entre départ et destination ; position exacte enregistrée.
- AC35 — Tous les joueurs connectés reçoivent « Voyage interrompu ! » avec warning rouge et OK, sans son.
- AC36 — OK revient à la carte si elle est accessible ; aucun verrouillage automatique.
- AC37 — Le MJ peut verrouiller ; toutes les fenêtres joueurs se ferment et le bouton est désactivé.
- AC38 — Le MJ reste capable de consulter/éditer la carte verrouillée ; les requêtes joueurs sont refusées côté autorité.
- AC39 — Déverrouiller réactive le bouton sans reprendre ni relancer de voyage.
- AC40 — Une nouvelle demande après incident part de la position intermédiaire, avec nouveau tirage ; des incidents successifs sont possibles.

### Robustesse et qualité

- AC41 — Les intentions invalides (NaN, hors image, carte ancienne, POI masqué, acteur réseau non autorisé) sont rejetées.
- AC42 — Une notification réseau répétée ou hors ordre ne provoque ni second déplacement ni deuxième alerte.
- AC43 — La reconnexion pendant un trajet récupère l'état courant sans second tirage ; après un trajet, la position finale est correcte.
- AC44 — La déconnexion du MJ ne permet pas aux joueurs de valider eux-mêmes ; la reprise conserve le résultat déjà tiré.
- AC45 — Deux MJ ne provoquent pas deux voyages simultanés ; si l'autorité est incertaine, les mutations sont bloquées.
- AC46 — Aucune donnée privée n'est accessible dans les snapshots publics, même en inspectant l'état client ou les messages réseau.
- AC47 — Pas d'historique persistant, de son, d'import/export JSON ni de dépendance à un autre module Nexus.
- AC48 — Fenêtres, raccourcis et styles n'interfèrent pas avec les outils standards Foundry ; aucune fuite d'écouteurs après fermeture.

## 13. Plan de tests

### Tests unitaires (Vitest)

- Validation : types, bornes, identifiants, POI détecté/masqué, destination libre, URL/chemins, chaînes malformées.
- Projection : comparer les clés sérialisées à une liste d'autorisation explicite ; aucun champ privé hérité par spread involontaire.
- Géométrie : interpolation aux bornes, angle des quatre directions, rapport image non carré, aller-retour écran/image, zoom et pan.
- Danger : N0/N5 déterministes ; tester juste en dessous, au seuil et juste au-dessus pour N1–N4 avec RNG injecté ; fraction intermédiaire valide.
- Automate : transitions valides et invalides, course entre deux demandes, double validation, verrouillage, changement de carte, refus, arrivée, interruption, nouveau voyage.
- Migration et duplication : données existantes valides, identifiants nouveaux, aucune mutation involontaire de l'original.
- Projections et récupération : finalisation idempotente, révision obsolète, relecture après écriture privée suivie d'un échec de publication publique.

### Tests d'intégration et manuels

Scénarios minimum : 1 MJ + 2 joueurs avec tailles de fenêtre différentes ; deux MJ ; connexion lente ; reconnexion au milieu d'un trajet ; verrouillage pendant l'animation et pendant l'alerte ; disparition du POI avant validation ; voyage vers un lieu détecté ; voyage libre ; N0 et N5 consécutifs ; changement de carte alors qu'une demande existe ; redémarrage du monde.

Contrôler la confidentialité avec un compte joueur sans privilège MJ, inspecter les documents et les payloads effectivement accessibles. Tester les chaînes de description malveillantes (HTML/script affiché comme texte) et l'impossibilité de publier un état canonique depuis un compte joueur. Ne pas traiter les tests simulés seuls comme une validation des permissions serveur.

Objectifs de performance proposés : image de fond jusqu'à 4096 px sur son plus grand axe sans ralentissement notable sur une machine courante ; 200 POI lisibles et interactifs ; pas d'émission réseau à chaque frame ; pas de rerender complet de la fenêtre à chaque tick. Mesurer et documenter les conditions de test, ne pas présenter ces chiffres comme garanties avant mesure.

## 14. Points à valider pendant P0

- Emplacement précis du bouton global dans Foundry V14 et méthode publique d'ajout sans patch du canvas.
- Mécanisme de document privé/public et confidentialité réellement appliquée aux joueurs. Les flags ne constituent pas une barrière d'accès par eux-mêmes.
- Authentification des intentions, comportement du canal module et autorité unique. En l'absence de garanties suffisantes, demander validation d'une alternative documentée ; ne pas masquer cette limite.
- Synchronisation de l'heure et comportement de récupération après déconnexion ; latence résiduelle acceptable lors de l'arrêt secret.
- Chargement et sélection des images locales/S3 selon les permissions Foundry.
- Choix ergonomiques proposés : taille des marqueurs, plage de zoom, intervalle d'interruption 10–90 %, N0 par défaut, annulation des demandes, priorité du verrouillage, opérations bloquées pendant les trois secondes.

Aucun prototype exécutable Foundry n'a été testé au moment de la rédaction. Les choix d'architecture ci-dessus sont des recommandations de mise en œuvre, pas des garanties de compatibilité déjà mesurées.

## 15. Références techniques officielles

Documentation V14 consultée pour identifier les classes publiques utiles :

- [Index API Foundry V14](https://foundryvtt.com/api/v14/)
- [ApplicationV2](https://foundryvtt.com/api/v14/classes/foundry.applications.api.ApplicationV2.html)
- [Namespace applications.api](https://foundryvtt.com/api/v14/modules/foundry.applications.api.html)
- [FilePicker](https://foundryvtt.com/api/v14/classes/foundry.applications.apps.FilePicker.html)
- [Game](https://foundryvtt.com/api/v14/classes/foundry.Game.html)
- [JournalEntry](https://foundryvtt.com/api/v14/classes/foundry.documents.JournalEntry.html)
- [JournalEntryData / ownership](https://foundryvtt.com/api/v14/interfaces/foundry.documents.types.JournalEntryData.html)

Vérifier les signatures et hooks exacts sur le build V14 utilisé par le développeur avant toute implémentation. Ne pas utiliser la documentation d'une version antérieure pour contourner une incompatibilité sans l'identifier.
