export const MODULE_ID = "nexus-galactic-navigation";
export const SCHEMA_VERSION = 1;
export const TRAVEL_DURATION_MS = 3000;
export const LIMITS = {
  nameMax: 120,
  descriptionMax: 8000,
  pathMax: 1024,
  markerMin: 16,
  markerMax: 128,
  markerDefault: 40,
  poisMax: 500,
  mapsMax: 200
} as const;
/** Proposition validée : arrêt entre 10 % et 90 % du trajet. */
export const STOP_RANGE = { min: 0.1, max: 0.9 } as const;
/** Deux points plus proches que cette distance normalisée sont confondus. */
export const SAME_POINT_EPSILON = 1e-4;
export const UNKNOWN_PLACE = "Lieu inconnu";
