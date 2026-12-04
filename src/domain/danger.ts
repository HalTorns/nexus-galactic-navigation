import { STOP_RANGE } from "./constants";
import type { Danger } from "./types";

export const DANGERS: readonly Danger[] = [0, 1, 2, 3, 4, 5];
export const isDanger = (value: unknown): value is Danger =>
  typeof value === "number" && (DANGERS as readonly number[]).includes(value);

/** Chance d'interruption en pourcentage (N0 0 %, N5 100 %). */
export const interruptionChance = (danger: Danger) => danger * 20;

export interface TravelResolution {
  interrupted: boolean;
  stopFraction: number;
}

/**
 * Un seul tirage de résultat (sauf N0/N5, déterministes), puis un tirage indépendant de la
 * position d'arrêt uniquement en cas d'interruption.
 */
export function resolveTravel(danger: Danger, random: () => number): TravelResolution {
  const interrupted = danger === 5 || (danger !== 0 && random() < danger / 5);
  if (!interrupted) return { interrupted, stopFraction: 1 };
  const r = Math.min(Math.max(random(), 0), 1);
  const stopFraction = STOP_RANGE.min + r * (STOP_RANGE.max - STOP_RANGE.min);
  return { interrupted, stopFraction };
}
