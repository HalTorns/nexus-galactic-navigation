import { SAME_POINT_EPSILON } from "./constants";
import type { Point } from "./types";

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export function interpolate(a: Point, b: Point, t: number): Point {
  const p = clamp01(t);
  return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p };
}

/** Cap en degrés, 0° = vers le haut, sens horaire, en tenant compte du rapport de l'image. */
export function heading(a: Point, b: Point, width: number, height: number): number {
  const deg = (Math.atan2((b.x - a.x) * width, -(b.y - a.y) * height) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export const isUnitPoint = (value: unknown): value is Point => {
  if (typeof value !== "object" || value === null) return false;
  const { x, y } = value as Record<string, unknown>;
  return isFiniteNumber(x) && isFiniteNumber(y) && x >= 0 && x <= 1 && y >= 0 && y <= 1;
};

export const clampPoint = (point: Point): Point => ({ x: clamp01(point.x), y: clamp01(point.y) });

export const samePoint = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.y - b.y) < SAME_POINT_EPSILON;

/** Accélération puis décélération douces : fraction de distance pour une fraction de temps. */
export const easeInOutSine = (t: number) => (1 - Math.cos(Math.PI * clamp01(t))) / 2;

/** Inverse d'easeInOutSine : fraction de temps pour atteindre une fraction de distance. */
export const easeInOutSineInverse = (f: number) => Math.acos(1 - 2 * clamp01(f)) / Math.PI;

/** Progression d'un trajet entre 0 et 1 à l'instant `now`. */
export const travelProgress = (startedAt: number, durationMs: number, now: number) =>
  durationMs <= 0 ? 1 : clamp01((now - startedAt) / durationMs);
