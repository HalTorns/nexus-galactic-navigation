import { describe, expect, it } from "vitest";
import {
  easeInOutSine,
  easeInOutSineInverse,
  heading,
  interpolate,
  isUnitPoint,
  travelProgress
} from "../../src/domain";

describe("géométrie", () => {
  it("interpole aux bornes et borne t", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 1, y: 0.5 };
    expect(interpolate(a, b, 0)).toEqual(a);
    expect(interpolate(a, b, 1)).toEqual(b);
    expect(interpolate(a, b, 2)).toEqual(b);
    expect(interpolate(a, b, -1)).toEqual(a);
    expect(interpolate(a, b, 0.5)).toEqual({ x: 0.5, y: 0.25 });
  });

  it("calcule le cap dans les quatre directions", () => {
    const c = { x: 0.5, y: 0.5 };
    expect(heading(c, { x: 0.5, y: 0 }, 1, 1)).toBeCloseTo(0);
    expect(heading(c, { x: 1, y: 0.5 }, 1, 1)).toBeCloseTo(90);
    expect(heading(c, { x: 0.5, y: 1 }, 1, 1)).toBeCloseTo(180);
    expect(heading(c, { x: 0, y: 0.5 }, 1, 1)).toBeCloseTo(270);
  });

  it("tient compte du rapport largeur/hauteur", () => {
    // Image 2:1 : un déplacement normalisé égal en x et y fait un angle < 45° depuis l'horizontale.
    const angle = heading({ x: 0, y: 1 }, { x: 0.5, y: 0.5 }, 2000, 1000);
    expect(angle).toBeCloseTo(63.43, 1);
  });

  it("valide les points normalisés", () => {
    expect(isUnitPoint({ x: 0, y: 1 })).toBe(true);
    expect(isUnitPoint({ x: NaN, y: 0 })).toBe(false);
    expect(isUnitPoint({ x: 1.01, y: 0 })).toBe(false);
    expect(isUnitPoint({ x: Infinity, y: 0 })).toBe(false);
    expect(isUnitPoint(null)).toBe(false);
  });

  it("calcule la progression d'un trajet", () => {
    expect(travelProgress(1000, 3000, 500)).toBe(0);
    expect(travelProgress(1000, 3000, 2500)).toBe(0.5);
    expect(travelProgress(1000, 3000, 9000)).toBe(1);
  });
});

describe("easeInOutSine", () => {
  it("bornes, symétrie et inverse", () => {
    expect(easeInOutSine(0)).toBe(0);
    expect(easeInOutSine(1)).toBe(1);
    expect(easeInOutSine(0.5)).toBeCloseTo(0.5);
    expect(easeInOutSine(-1)).toBe(0);
    expect(easeInOutSine(2)).toBe(1);
    expect(easeInOutSineInverse(0)).toBe(0);
    expect(easeInOutSineInverse(1)).toBe(1);
    for (const f of [0.1, 0.25, 0.42, 0.9]) {
      expect(easeInOutSine(easeInOutSineInverse(f))).toBeCloseTo(f, 12);
      expect(easeInOutSineInverse(easeInOutSine(f))).toBeCloseTo(f, 12);
    }
  });
});
