import { emptyState, type Context, type GalacticMap, type PrivateState } from "../../src/domain";

export function makeMap(id = "map1"): GalacticMap {
  return {
    id,
    name: "Secteur Hélios",
    background: { path: "worlds/test/helios.webp", width: 2000, height: 1000 },
    defaultPosition: { x: 0.1, y: 0.5 },
    revision: 0,
    pois: [
      {
        id: "known1",
        name: "Station Kepler",
        logo: { kind: "builtin", key: "station" },
        markerSize: 40,
        position: { x: 0.8, y: 0.5 },
        description: "Secret de la station",
        illustration: "worlds/test/kepler.webp",
        discovery: "known"
      },
      {
        id: "detect1",
        name: "Épave secrète",
        logo: { kind: "builtin", key: "question" },
        markerSize: 32,
        position: { x: 0.5, y: 0.2 },
        description: "Description cachée",
        illustration: "worlds/test/epave.webp",
        discovery: "detected"
      },
      {
        id: "hidden1",
        name: "Base cachée",
        logo: { kind: "image", path: "worlds/test/base.webp" },
        markerSize: 64,
        position: { x: 0.3, y: 0.9 },
        description: "Ne doit jamais fuiter",
        illustration: null,
        discovery: "hidden"
      }
    ]
  };
}

export function publishedState(): PrivateState {
  return {
    ...emptyState(),
    maps: [makeMap()],
    activeMapId: "map1",
    position: { mapId: "map1", point: { x: 0.1, y: 0.5 }, headingDeg: 0 }
  };
}

export function context(overrides: Partial<Context> = {}): Context {
  let counter = 0;
  return {
    userId: "gm",
    isGM: true,
    now: 1_000_000,
    random: () => 0.5,
    newId: () => `id${++counter}`,
    ...overrides
  };
}

export const player = (overrides: Partial<Context> = {}) =>
  context({ userId: "player1", isGM: false, ...overrides });
