import { describe, expect, it } from "vitest";
import { resolveTravel, type Danger } from "../../src/domain";

describe("résolution du risque", () => {
  it("N0 garantit l'arrivée sans consommer de tirage", () => {
    let calls = 0;
    const r = resolveTravel(0, () => (calls++, 0));
    expect(r).toEqual({ interrupted: false, stopFraction: 1 });
    expect(calls).toBe(0);
  });

  it("N5 garantit une interruption même aux bornes du générateur", () => {
    for (const v of [0, 0.999999]) {
      const r = resolveTravel(5, () => v);
      expect(r.interrupted).toBe(true);
      expect(r.stopFraction).toBeGreaterThanOrEqual(0.1);
      expect(r.stopFraction).toBeLessThanOrEqual(0.9);
    }
  });

  it.each([1, 2, 3, 4] as Danger[])("N%i suit le seuil", (danger) => {
    const threshold = danger / 5;
    expect(resolveTravel(danger, () => threshold - 1e-9).interrupted).toBe(true);
    expect(resolveTravel(danger, () => threshold).interrupted).toBe(false);
    expect(resolveTravel(danger, () => threshold + 1e-9).interrupted).toBe(false);
  });

  it("tire la position d'arrêt indépendamment, entre 10 et 90 %", () => {
    const values = [0, 0];
    expect(resolveTravel(3, () => values.shift()!).stopFraction).toBeCloseTo(0.1);
    const high = [0, 1];
    expect(resolveTravel(3, () => high.shift()!).stopFraction).toBeCloseTo(0.9);
  });
});
