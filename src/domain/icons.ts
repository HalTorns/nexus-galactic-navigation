/** Logos intégrés : icônes Font Awesome fournies par Foundry (aucun fichier distribué). */
export interface BuiltinIcon {
  key: string;
  label: string;
  className: string;
  /** Rotation à appliquer pour que l'icône pointe vers le haut (vaisseau). */
  upOffsetDeg: number;
}

export const POI_ICONS: readonly BuiltinIcon[] = [
  { key: "planet", label: "Planète", className: "fa-solid fa-earth-europe", upOffsetDeg: 0 },
  { key: "globe", label: "Monde", className: "fa-solid fa-globe", upOffsetDeg: 0 },
  { key: "sun", label: "Étoile", className: "fa-solid fa-sun", upOffsetDeg: 0 },
  { key: "moon", label: "Lune", className: "fa-solid fa-moon", upOffsetDeg: 0 },
  { key: "star", label: "Repère", className: "fa-solid fa-star", upOffsetDeg: 0 },
  { key: "circle", label: "Point", className: "fa-solid fa-circle-dot", upOffsetDeg: 0 },
  { key: "station", label: "Station", className: "fa-solid fa-satellite", upOffsetDeg: 0 },
  { key: "relay", label: "Relais", className: "fa-solid fa-tower-broadcast", upOffsetDeg: 0 },
  { key: "dish", label: "Antenne", className: "fa-solid fa-satellite-dish", upOffsetDeg: 0 },
  { key: "asteroid", label: "Astéroïde", className: "fa-solid fa-meteor", upOffsetDeg: 0 },
  { key: "anomaly", label: "Anomalie", className: "fa-solid fa-atom", upOffsetDeg: 0 },
  { key: "eye", label: "Œil", className: "fa-solid fa-eye", upOffsetDeg: 0 },
  { key: "ship", label: "Vaisseau", className: "fa-solid fa-shuttle-space", upOffsetDeg: 0 },
  { key: "fighter", label: "Chasseur", className: "fa-solid fa-jet-fighter", upOffsetDeg: 0 },
  { key: "danger", label: "Danger", className: "fa-solid fa-triangle-exclamation", upOffsetDeg: 0 },
  { key: "radiation", label: "Radiation", className: "fa-solid fa-radiation", upOffsetDeg: 0 },
  { key: "skull", label: "Crâne", className: "fa-solid fa-skull", upOffsetDeg: 0 },
  { key: "question", label: "Inconnu", className: "fa-solid fa-question", upOffsetDeg: 0 },
  { key: "flag", label: "Drapeau", className: "fa-solid fa-flag", upOffsetDeg: 0 },
  { key: "gem", label: "Ressource", className: "fa-solid fa-gem", upOffsetDeg: 0 },
  { key: "industry", label: "Industrie", className: "fa-solid fa-industry", upOffsetDeg: 0 },
  { key: "pin", label: "Lieu", className: "fa-solid fa-location-dot", upOffsetDeg: 0 }
];

export const SHIP_ICONS: readonly BuiltinIcon[] = [
  { key: "jet", label: "Chasseur", className: "fa-solid fa-jet-fighter-up", upOffsetDeg: 0 },
  { key: "plane", label: "Aile", className: "fa-solid fa-plane-up", upOffsetDeg: 0 },
  { key: "shuttle", label: "Navette", className: "fa-solid fa-shuttle-space", upOffsetDeg: -90 },
  { key: "rocket", label: "Fusée", className: "fa-solid fa-rocket", upOffsetDeg: -45 },
  { key: "arrow", label: "Flèche", className: "fa-solid fa-location-arrow", upOffsetDeg: -45 },
  { key: "caret", label: "Triangle", className: "fa-solid fa-caret-up", upOffsetDeg: 0 }
];

export const DEFAULT_POI_ICON = "planet";
export const DEFAULT_SHIP_ICON = "jet";

export const findIcon = (list: readonly BuiltinIcon[], key: string) =>
  list.find((icon) => icon.key === key);
