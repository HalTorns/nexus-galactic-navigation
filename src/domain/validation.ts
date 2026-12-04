import { DEFAULT_SHIP_ICON, findIcon, POI_ICONS, SHIP_ICONS } from "./icons";
import { LIMITS, SCHEMA_VERSION } from "./constants";
import { isDanger } from "./danger";
import { isFiniteNumber, isUnitPoint } from "./geometry";
import type {
  Destination,
  Discovery,
  GalacticMap,
  Logo,
  MapBackground,
  Phase,
  PlayerShip,
  Point,
  PointOfInterest,
  PrivateState,
  ShipPosition,
  TravelPrivate,
  TravelRequest
} from "./types";

export class ValidationError extends Error {
  constructor(
    readonly path: string,
    message: string
  ) {
    super(`${path} : ${message}`);
  }
}

type Rec = Record<string, unknown>;
const isRecord = (value: unknown): value is Rec =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function rec(value: unknown, path: string): Rec {
  if (!isRecord(value)) throw new ValidationError(path, "objet attendu");
  return value;
}

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const isId = (value: unknown): value is string =>
  typeof value === "string" && ID_RE.test(value);

function id(value: unknown, path: string): string {
  if (!isId(value)) throw new ValidationError(path, "identifiant invalide");
  return value;
}

export function cleanName(value: unknown, path = "nom"): string {
  if (typeof value !== "string") throw new ValidationError(path, "texte attendu");
  const name = value.replace(/\s+/g, " ").trim();
  if (name.length < 1 || name.length > LIMITS.nameMax)
    throw new ValidationError(path, `1 à ${LIMITS.nameMax} caractères`);
  return name;
}

function text(value: unknown, path: string, max: number): string {
  if (typeof value !== "string") throw new ValidationError(path, "texte attendu");
  if (value.length > max) throw new ValidationError(path, `${max} caractères au plus`);
  return value;
}

// Pas d'URL distante ni de schéma (javascript:, data:…) : chemins choisis via le sélecteur Foundry.
const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;
export function isSafePath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= LIMITS.pathMax &&
    !SCHEME_RE.test(value) &&
    !value.startsWith("//") &&
    // eslint-disable-next-line no-control-regex
    !/[<>"'`\\\u0000-\u001f]/.test(value)
  );
}

function path(value: unknown, at: string): string {
  if (!isSafePath(value)) throw new ValidationError(at, "chemin de fichier invalide");
  return value;
}

function nullablePath(value: unknown, at: string): string | null {
  return value === null || value === undefined || value === "" ? null : path(value, at);
}

export function point(value: unknown, at: string): Point {
  if (!isUnitPoint(value)) throw new ValidationError(at, "point hors de l'image");
  return { x: value.x, y: value.y };
}

function nullablePoint(value: unknown, at: string): Point | null {
  return value === null || value === undefined ? null : point(value, at);
}

export function logo(value: unknown, at: string, ship = false): Logo {
  const raw = rec(value, at);
  if (raw.kind === "builtin") {
    const key = raw.key;
    if (typeof key !== "string" || !findIcon(ship ? SHIP_ICONS : POI_ICONS, key))
      throw new ValidationError(at, "icône intégrée inconnue");
    return { kind: "builtin", key };
  }
  if (raw.kind === "image") return { kind: "image", path: path(raw.path, `${at}.path`) };
  throw new ValidationError(at, "logo invalide");
}

function integer(value: unknown, at: string, min: number, max: number): number {
  if (!Number.isSafeInteger(value) || (value as number) < min || (value as number) > max)
    throw new ValidationError(at, `entier entre ${min} et ${max} attendu`);
  return value as number;
}

const DISCOVERIES: readonly Discovery[] = ["hidden", "detected", "known"];
function discovery(value: unknown, at: string): Discovery {
  if (!DISCOVERIES.includes(value as Discovery)) throw new ValidationError(at, "état invalide");
  return value as Discovery;
}

export function parsePoi(value: unknown, at = "poi"): PointOfInterest {
  const raw = rec(value, at);
  return {
    id: id(raw.id, `${at}.id`),
    name: cleanName(raw.name, `${at}.name`),
    logo: logo(raw.logo, `${at}.logo`),
    markerSize: integer(raw.markerSize, `${at}.markerSize`, LIMITS.markerMin, LIMITS.markerMax),
    position: point(raw.position, `${at}.position`),
    description: text(raw.description ?? "", `${at}.description`, LIMITS.descriptionMax),
    illustration: nullablePath(raw.illustration, `${at}.illustration`),
    discovery: discovery(raw.discovery, `${at}.discovery`)
  };
}

function background(value: unknown, at: string): MapBackground | null {
  if (value === null || value === undefined) return null;
  const raw = rec(value, at);
  const size = (v: unknown, p: string) => {
    if (!isFiniteNumber(v) || v <= 0 || v > 100_000)
      throw new ValidationError(p, "taille invalide");
    return v;
  };
  return {
    path: path(raw.path, `${at}.path`),
    width: size(raw.width, `${at}.width`),
    height: size(raw.height, `${at}.height`)
  };
}

export function parseMap(value: unknown, at = "carte"): GalacticMap {
  const raw = rec(value, at);
  if (!Array.isArray(raw.pois) || raw.pois.length > LIMITS.poisMax)
    throw new ValidationError(`${at}.pois`, `liste de ${LIMITS.poisMax} lieux au plus attendue`);
  const pois = raw.pois.map((poi, index) => parsePoi(poi, `${at}.pois[${index}]`));
  if (new Set(pois.map((poi) => poi.id)).size !== pois.length)
    throw new ValidationError(`${at}.pois`, "identifiants dupliqués");
  return {
    id: id(raw.id, `${at}.id`),
    name: cleanName(raw.name, `${at}.name`),
    background: background(raw.background, `${at}.background`),
    defaultPosition: nullablePoint(raw.defaultPosition, `${at}.defaultPosition`),
    pois,
    revision: integer(raw.revision ?? 0, `${at}.revision`, 0, Number.MAX_SAFE_INTEGER)
  };
}

export function parseShip(value: unknown, at = "vaisseau"): PlayerShip {
  const raw = rec(value, at);
  return { name: cleanName(raw.name, `${at}.name`), logo: logo(raw.logo, `${at}.logo`, true) };
}

function heading(value: unknown, at: string): number {
  if (!isFiniteNumber(value) || value < 0 || value >= 360)
    throw new ValidationError(at, "cap invalide");
  return value;
}

function position(value: unknown, at: string): ShipPosition | null {
  if (value === null || value === undefined) return null;
  const raw = rec(value, at);
  return {
    mapId: id(raw.mapId, `${at}.mapId`),
    point: point(raw.point, `${at}.point`),
    headingDeg: heading(raw.headingDeg ?? 0, `${at}.headingDeg`)
  };
}

export function parseDestination(value: unknown, at = "destination"): Destination {
  const raw = rec(value, at);
  if (raw.kind === "poi") return { kind: "poi", poiId: id(raw.poiId, `${at}.poiId`) };
  if (raw.kind === "point") return { kind: "point", point: point(raw.point, `${at}.point`) };
  throw new ValidationError(at, "destination invalide");
}

function time(value: unknown, at: string): number {
  if (!isFiniteNumber(value) || value < 0) throw new ValidationError(at, "horodatage invalide");
  return value;
}

function request(value: unknown, at: string): TravelRequest | null {
  if (value === null || value === undefined) return null;
  const raw = rec(value, at);
  return {
    id: id(raw.id, `${at}.id`),
    mapId: id(raw.mapId, `${at}.mapId`),
    requesterId: id(raw.requesterId, `${at}.requesterId`),
    origin: point(raw.origin, `${at}.origin`),
    destination: parseDestination(raw.destination, `${at}.destination`),
    resolvedDestination: point(raw.resolvedDestination, `${at}.resolvedDestination`),
    createdAt: time(raw.createdAt, `${at}.createdAt`),
    mapRevision: integer(raw.mapRevision, `${at}.mapRevision`, 0, Number.MAX_SAFE_INTEGER)
  };
}

function travel(value: unknown, at: string): TravelPrivate | null {
  if (value === null || value === undefined) return null;
  const raw = rec(value, at);
  if (!isDanger(raw.danger)) throw new ValidationError(`${at}.danger`, "niveau invalide");
  if (raw.visibleDanger !== null && raw.visibleDanger !== raw.danger)
    throw new ValidationError(`${at}.visibleDanger`, "niveau visible incohérent");
  if (raw.outcome !== "arrived" && raw.outcome !== "interrupted")
    throw new ValidationError(`${at}.outcome`, "résultat invalide");
  const stop = raw.stopFraction;
  if (!isFiniteNumber(stop) || (raw.outcome === "arrived" ? stop !== 1 : !(stop > 0 && stop < 1)))
    throw new ValidationError(`${at}.stopFraction`, "fraction invalide");
  const durationMs = time(raw.durationMs, `${at}.durationMs`);
  return {
    id: id(raw.id, `${at}.id`),
    mapId: id(raw.mapId, `${at}.mapId`),
    origin: point(raw.origin, `${at}.origin`),
    destination: point(raw.destination, `${at}.destination`),
    startedAt: time(raw.startedAt, `${at}.startedAt`),
    durationMs,
    headingDeg: heading(raw.headingDeg, `${at}.headingDeg`),
    visibleDanger: raw.visibleDanger as TravelPrivate["visibleDanger"],
    danger: raw.danger,
    outcome: raw.outcome,
    stopFraction: stop,
    finishAt: time(raw.finishAt, `${at}.finishAt`)
  };
}

export const DEFAULT_SHIP: PlayerShip = {
  name: "Vaisseau",
  logo: { kind: "builtin", key: DEFAULT_SHIP_ICON }
};

export function emptyState(): PrivateState {
  return {
    schemaVersion: SCHEMA_VERSION,
    revision: 0,
    maps: [],
    activeMapId: null,
    locked: false,
    ship: structuredClone(DEFAULT_SHIP),
    position: null,
    phase: "idle",
    pending: null,
    travel: null
  };
}

const PHASES: readonly Phase[] = ["idle", "pending", "travelling"];

/** Valide et migre l'état stocké. Un état vide ou absent donne l'état initial. */
export function parseState(value: unknown): PrivateState {
  if (value === null || value === undefined || (isRecord(value) && Object.keys(value).length === 0))
    return emptyState();
  const raw = rec(value, "état");
  const version = raw.schemaVersion;
  if (version !== SCHEMA_VERSION)
    throw new ValidationError(
      "état.schemaVersion",
      `version ${String(version)} non prise en charge`
    );
  if (!Array.isArray(raw.maps) || raw.maps.length > LIMITS.mapsMax)
    throw new ValidationError("état.maps", "liste de cartes invalide");
  const maps = raw.maps.map((map, index) => parseMap(map, `état.maps[${index}]`));
  if (new Set(maps.map((map) => map.id)).size !== maps.length)
    throw new ValidationError("état.maps", "identifiants dupliqués");
  if (!PHASES.includes(raw.phase as Phase))
    throw new ValidationError("état.phase", "phase invalide");
  if (typeof raw.locked !== "boolean") throw new ValidationError("état.locked", "booléen attendu");
  const state: PrivateState = {
    schemaVersion: SCHEMA_VERSION,
    revision: integer(raw.revision, "état.revision", 0, Number.MAX_SAFE_INTEGER),
    maps,
    activeMapId: raw.activeMapId === null ? null : id(raw.activeMapId, "état.activeMapId"),
    locked: raw.locked,
    ship: parseShip(raw.ship, "état.ship"),
    position: position(raw.position, "état.position"),
    phase: raw.phase as Phase,
    pending: request(raw.pending, "état.pending"),
    travel: travel(raw.travel, "état.travel")
  };
  const broken = invariantViolations(state);
  if (broken.length) throw new ValidationError("état", broken.join(", "));
  return state;
}

/** Invariants du cycle de vie (§7). Retourne la liste des violations. */
export function invariantViolations(state: PrivateState): string[] {
  const errors: string[] = [];
  const active = state.maps.find((map) => map.id === state.activeMapId);
  if (state.activeMapId !== null && !active) errors.push("carte active inconnue");
  if (state.position && state.position.mapId !== state.activeMapId)
    errors.push("position hors de la carte active");
  if (active && !state.position) errors.push("carte active sans position du vaisseau");
  if (!active && state.phase !== "idle") errors.push("voyage sans carte active");
  if ((state.phase === "pending") !== (state.pending !== null)) errors.push("demande incohérente");
  if ((state.phase === "travelling") !== (state.travel !== null)) errors.push("voyage incohérent");
  if (state.pending && state.pending.mapId !== state.activeMapId)
    errors.push("demande sur une autre carte");
  if (state.travel && state.travel.mapId !== state.activeMapId)
    errors.push("voyage sur une autre carte");
  return errors;
}
