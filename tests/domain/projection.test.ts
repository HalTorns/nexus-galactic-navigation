import { describe, expect, it } from "vitest";
import { projectPublic } from "../../src/domain";
import { publishedState } from "./fixture";

describe("projection publique", () => {
  const state = publishedState();
  const projected = projectPublic(state);
  const json = JSON.stringify(projected);

  it("n'inclut jamais un POI masqué", () => {
    expect(projected.activeMap!.pois.map(({ id }) => id)).toEqual(["known1", "detect1"]);
    for (const secret of ["hidden1", "Base cachée", "base.webp", "Ne doit jamais fuiter", "0.9"])
      expect(json).not.toContain(secret);
  });

  it("ne transmet que le logo et la position d'un lieu détecté", () => {
    const detected = projected.activeMap!.pois.find(({ id }) => id === "detect1")!;
    expect(Object.keys(detected).sort()).toEqual(
      ["discovery", "id", "logo", "markerSize", "position"].sort()
    );
    for (const secret of ["Épave secrète", "Description cachée", "epave.webp"])
      expect(json).not.toContain(secret);
  });

  it("transmet nom, description et illustration d'un lieu connu", () => {
    const known = projected.activeMap!.pois.find(({ id }) => id === "known1")!;
    expect(Object.keys(known).sort()).toEqual(
      [
        "description",
        "discovery",
        "id",
        "illustration",
        "logo",
        "markerSize",
        "name",
        "position"
      ].sort()
    );
  });

  it("n'expose ni les cartes inactives ni le résultat d'un voyage", () => {
    const withTravel = {
      ...state,
      maps: [...state.maps, { ...state.maps[0], id: "map2", name: "Carte inactive" }],
      phase: "travelling" as const,
      travel: {
        id: "t1",
        mapId: "map1",
        origin: { x: 0.1, y: 0.5 },
        destination: { x: 0.8, y: 0.5 },
        startedAt: 0,
        durationMs: 3000,
        headingDeg: 90,
        visibleDanger: null,
        danger: 3 as const,
        outcome: "interrupted" as const,
        stopFraction: 0.4321,
        finishAt: 1296
      }
    };
    const p = projectPublic(withTravel);
    expect(Object.keys(p.travel!).sort()).toEqual(
      [
        "destination",
        "durationMs",
        "headingDeg",
        "id",
        "mapId",
        "origin",
        "startedAt",
        "visibleDanger"
      ].sort()
    );
    const text = JSON.stringify(p);
    for (const secret of ["Carte inactive", "map2", "interrupted", "0.4321", "1296", '"danger"'])
      expect(text).not.toContain(secret);
  });
});
