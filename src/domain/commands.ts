import { LIMITS, TRAVEL_DURATION_MS } from "./constants";
import { isDanger, resolveTravel } from "./danger";
import { easeInOutSineInverse, heading, interpolate, samePoint } from "./geometry";
import {
  cleanName,
  invariantViolations,
  isId,
  parseDestination,
  parseMap,
  parseShip,
  point,
  ValidationError
} from "./validation";
import type {
  Danger,
  Destination,
  GalacticMap,
  Id,
  PlayerShip,
  Point,
  PrivateState,
  TravelPrivate
} from "./types";

export type Command =
  | { action: "saveMap"; map: GalacticMap; baseRevision: number | null }
  | { action: "duplicateMap"; mapId: Id; name: string }
  | { action: "deleteMap"; mapId: Id }
  | { action: "movePoi"; mapId: Id; poiId: Id; point: Point }
  | { action: "publish"; mapId: Id; point: Point }
  | { action: "unpublish" }
  | { action: "setLock"; locked: boolean }
  | { action: "setShip"; ship: PlayerShip }
  | { action: "moveShip"; point: Point }
  | { action: "depart"; destination: Destination; danger: Danger; dangerVisible: boolean }
  | { action: "approve"; requestId: Id; danger: Danger; dangerVisible: boolean }
  | { action: "refuse"; requestId: Id }
  | { action: "finalize"; travelId: Id }
  | { action: "request"; mapId: Id; mapRevision: number; destination: Destination }
  | { action: "cancel"; requestId: Id };

export type Action = Command["action"];
const PLAYER_ACTIONS: ReadonlySet<Action> = new Set(["request", "cancel"]);
export const isPlayerAction = (action: Action) => PLAYER_ACTIONS.has(action);

export interface Context {
  userId: Id;
  isGM: boolean;
  /** Heure serveur (ms). */
  now: number;
  random: () => number;
  newId: () => Id;
  /** Durée d'un voyage (réglage monde) ; 3 s par défaut. */
  travelMs?: number;
}

/** Retour d'une commande refusée : message lisible pour l'utilisateur. */
export type Result =
  | { ok: true; state: PrivateState; event?: { kind: "refused"; requesterId: Id } }
  | { ok: false; error: string };

type Rec = Record<string, unknown>;
const isRecord = (value: unknown): value is Rec =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const bool = (value: unknown, at: string) => {
  if (typeof value !== "boolean") throw new ValidationError(at, "booléen attendu");
  return value;
};
const id = (value: unknown, at: string) => {
  if (!isId(value)) throw new ValidationError(at, "identifiant invalide");
  return value;
};
const danger = (value: unknown) => {
  if (!isDanger(value)) throw new ValidationError("danger", "niveau N0 à N5 attendu");
  return value;
};
const revision = (value: unknown, at: string) => {
  if (!Number.isSafeInteger(value) || (value as number) < 0)
    throw new ValidationError(at, "révision invalide");
  return value as number;
};

/** Valide la forme d'une commande reçue du réseau. Lève ValidationError si invalide. */
export function parseCommand(value: unknown): Command {
  if (!isRecord(value)) throw new ValidationError("commande", "objet attendu");
  switch (value.action) {
    case "saveMap":
      return {
        action: "saveMap",
        map: parseMap(value.map),
        baseRevision:
          value.baseRevision === null ? null : revision(value.baseRevision, "baseRevision")
      };
    case "duplicateMap":
      return {
        action: "duplicateMap",
        mapId: id(value.mapId, "mapId"),
        name: cleanName(value.name)
      };
    case "deleteMap":
      return { action: "deleteMap", mapId: id(value.mapId, "mapId") };
    case "movePoi":
      return {
        action: "movePoi",
        mapId: id(value.mapId, "mapId"),
        poiId: id(value.poiId, "poiId"),
        point: point(value.point, "point")
      };
    case "publish":
      return {
        action: "publish",
        mapId: id(value.mapId, "mapId"),
        point: point(value.point, "point")
      };
    case "unpublish":
      return { action: "unpublish" };
    case "setLock":
      return { action: "setLock", locked: bool(value.locked, "locked") };
    case "setShip":
      return { action: "setShip", ship: parseShip(value.ship) };
    case "moveShip":
      return { action: "moveShip", point: point(value.point, "point") };
    case "depart":
      return {
        action: "depart",
        destination: parseDestination(value.destination),
        danger: danger(value.danger),
        dangerVisible: bool(value.dangerVisible, "dangerVisible")
      };
    case "approve":
      return {
        action: "approve",
        requestId: id(value.requestId, "requestId"),
        danger: danger(value.danger),
        dangerVisible: bool(value.dangerVisible, "dangerVisible")
      };
    case "refuse":
      return { action: "refuse", requestId: id(value.requestId, "requestId") };
    case "finalize":
      return { action: "finalize", travelId: id(value.travelId, "travelId") };
    case "request":
      return {
        action: "request",
        mapId: id(value.mapId, "mapId"),
        mapRevision: revision(value.mapRevision, "mapRevision"),
        destination: parseDestination(value.destination)
      };
    case "cancel":
      return { action: "cancel", requestId: id(value.requestId, "requestId") };
    default:
      throw new ValidationError("commande", "action inconnue");
  }
}

const fail = (error: string): Result => ({ ok: false, error });
const activeMap = (state: PrivateState) => state.maps.find(({ id }) => id === state.activeMapId);
const TRAVELLING = "Action impossible pendant un voyage.";

/** Une demande devient caduque si sa destination n'est plus valide sur la carte active. */
function pendingStillValid(state: PrivateState): boolean {
  const pending = state.pending;
  if (!pending) return true;
  const map = activeMap(state);
  if (!map || map.id !== pending.mapId || state.locked) return false;
  if (!state.position || !samePoint(state.position.point, pending.origin)) return false;
  if (pending.destination.kind === "point") return true;
  const poiId = pending.destination.poiId;
  const poi = map.pois.find(({ id }) => id === poiId);
  return (
    !!poi && poi.discovery !== "hidden" && samePoint(poi.position, pending.resolvedDestination)
  );
}

function dropStalePending(state: PrivateState): PrivateState {
  return pendingStillValid(state) ? state : { ...state, phase: "idle", pending: null };
}

interface Resolved {
  point: Point;
}

function resolveDestination(
  map: GalacticMap,
  destination: Destination,
  allowHidden: boolean
): Resolved | string {
  if (destination.kind === "point") return { point: destination.point };
  const poi = map.pois.find(({ id }) => id === destination.poiId);
  if (!poi || (poi.discovery === "hidden" && !allowHidden)) return "Destination indisponible.";
  return { point: poi.position };
}

function startTravel(
  state: PrivateState,
  map: GalacticMap,
  destination: Point,
  level: Danger,
  dangerVisible: boolean,
  ctx: Context
): PrivateState {
  const origin = state.position!.point;
  const { interrupted, stopFraction } = resolveTravel(level, ctx.random);
  const width = map.background?.width ?? 1;
  const height = map.background?.height ?? 1;
  const headingDeg = heading(origin, destination, width, height);
  const travel: TravelPrivate = {
    id: ctx.newId(),
    mapId: map.id,
    origin,
    destination,
    startedAt: ctx.now,
    durationMs: ctx.travelMs ?? TRAVEL_DURATION_MS,
    headingDeg,
    visibleDanger: dangerVisible ? level : null,
    danger: level,
    outcome: interrupted ? "interrupted" : "arrived",
    stopFraction,
    // Le vaisseau suit easeInOutSine : il atteint la fraction d'arrêt à easeInOutSineInverse(f).
    finishAt: ctx.now + (ctx.travelMs ?? TRAVEL_DURATION_MS) * easeInOutSineInverse(stopFraction)
  };
  return {
    ...state,
    phase: "travelling",
    pending: null,
    travel,
    position: { ...state.position!, headingDeg }
  };
}

/** Marge de désynchronisation tolérée entre horloges estimées (changement de MJ actif). */
const CLOCK_RESET_MS = 10_000;

/**
 * L'heure serveur Foundry est le temps écoulé depuis le démarrage du serveur : après un
 * redémarrage pendant un voyage, elle repart de zéro. Un voyage « dans le futur » est alors dû.
 */
export const travelDue = (travel: { startedAt: number; finishAt: number }, now: number) =>
  now >= travel.finishAt || now < travel.startedAt - CLOCK_RESET_MS;

function apply(state: PrivateState, command: Command, ctx: Context): Result {
  if (!ctx.isGM && !isPlayerAction(command.action)) return fail("Action réservée au MJ.");
  const map = activeMap(state);
  switch (command.action) {
    case "saveMap": {
      const index = state.maps.findIndex(({ id }) => id === command.map.id);
      if (index < 0) {
        if (command.baseRevision !== null) return fail("Carte introuvable.");
        if (state.maps.length >= LIMITS.mapsMax) return fail("Nombre maximal de cartes atteint.");
        return {
          ok: true,
          state: { ...state, maps: [...state.maps, { ...command.map, revision: 0 }] }
        };
      }
      const current = state.maps[index];
      if (command.baseRevision !== current.revision)
        return fail("La carte a été modifiée entre-temps : rouvrez l'éditeur.");
      if (current.id === state.activeMapId && state.phase === "travelling") return fail(TRAVELLING);
      if (current.id === state.activeMapId && !command.map.background)
        return fail("La carte publiée doit garder une image de fond.");
      const maps = state.maps.slice();
      maps[index] = { ...command.map, revision: current.revision + 1 };
      return { ok: true, state: dropStalePending({ ...state, maps }) };
    }
    case "duplicateMap": {
      const source = state.maps.find(({ id }) => id === command.mapId);
      if (!source) return fail("Carte introuvable.");
      if (state.maps.length >= LIMITS.mapsMax) return fail("Nombre maximal de cartes atteint.");
      const copy: GalacticMap = {
        ...structuredClone(source),
        id: ctx.newId(),
        name: command.name,
        revision: 0,
        pois: source.pois.map((poi) => ({ ...structuredClone(poi), id: ctx.newId() }))
      };
      return { ok: true, state: { ...state, maps: [...state.maps, copy] } };
    }
    case "deleteMap": {
      if (command.mapId === state.activeMapId)
        return fail("Dépubliez la carte avant de la supprimer.");
      if (!state.maps.some(({ id }) => id === command.mapId)) return fail("Carte introuvable.");
      return {
        ok: true,
        state: { ...state, maps: state.maps.filter(({ id }) => id !== command.mapId) }
      };
    }
    case "movePoi": {
      const index = state.maps.findIndex(({ id }) => id === command.mapId);
      if (index < 0) return fail("Carte introuvable.");
      const target = state.maps[index];
      if (target.id === state.activeMapId && state.phase === "travelling") return fail(TRAVELLING);
      const poiIndex = target.pois.findIndex(({ id }) => id === command.poiId);
      if (poiIndex < 0) return fail("Lieu introuvable.");
      const pois = target.pois.slice();
      pois[poiIndex] = { ...pois[poiIndex], position: command.point };
      const maps = state.maps.slice();
      maps[index] = { ...target, pois, revision: target.revision + 1 };
      return { ok: true, state: dropStalePending({ ...state, maps }) };
    }
    case "publish": {
      if (state.phase === "travelling") return fail(TRAVELLING);
      const target = state.maps.find(({ id }) => id === command.mapId);
      if (!target) return fail("Carte introuvable.");
      if (!target.background) return fail("Choisissez une image de fond avant de publier.");
      return {
        ok: true,
        state: {
          ...state,
          activeMapId: target.id,
          position: { mapId: target.id, point: command.point, headingDeg: 0 },
          phase: "idle",
          pending: null
        }
      };
    }
    case "unpublish":
      if (state.phase === "travelling") return fail(TRAVELLING);
      return {
        ok: true,
        state: { ...state, activeMapId: null, position: null, phase: "idle", pending: null }
      };
    case "setLock":
      return { ok: true, state: dropStalePending({ ...state, locked: command.locked }) };
    case "setShip":
      return { ok: true, state: { ...state, ship: command.ship } };
    case "moveShip": {
      if (!map || !state.position) return fail("Aucune carte publiée.");
      if (state.phase === "travelling") return fail(TRAVELLING);
      return {
        ok: true,
        state: {
          ...state,
          position: { ...state.position, point: command.point },
          phase: "idle",
          pending: null
        }
      };
    }
    case "depart": {
      if (!map || !state.position) return fail("Aucune carte publiée.");
      if (state.phase !== "idle")
        return fail(state.phase === "pending" ? "Une demande est en attente." : TRAVELLING);
      const resolved = resolveDestination(map, command.destination, true);
      if (typeof resolved === "string") return fail(resolved);
      if (samePoint(resolved.point, state.position.point))
        return fail("Le vaisseau est déjà à cette position.");
      return {
        ok: true,
        state: startTravel(state, map, resolved.point, command.danger, command.dangerVisible, ctx)
      };
    }
    case "approve": {
      const pending = state.pending;
      if (state.phase !== "pending" || !pending || pending.id !== command.requestId)
        return fail("Cette demande n'est plus d'actualité.");
      if (!map || !pendingStillValid(state)) {
        return { ok: true, state: { ...state, phase: "idle", pending: null } };
      }
      return {
        ok: true,
        state: startTravel(
          state,
          map,
          pending.resolvedDestination,
          command.danger,
          command.dangerVisible,
          ctx
        )
      };
    }
    case "refuse": {
      const pending = state.pending;
      if (!pending || pending.id !== command.requestId)
        return fail("Cette demande n'est plus d'actualité.");
      return {
        ok: true,
        state: { ...state, phase: "idle", pending: null },
        event: { kind: "refused", requesterId: pending.requesterId }
      };
    }
    case "cancel": {
      const pending = state.pending;
      if (!pending || pending.id !== command.requestId)
        return fail("Cette demande n'est plus d'actualité.");
      if (!ctx.isGM && pending.requesterId !== ctx.userId)
        return fail("Seul le demandeur ou le MJ peut annuler.");
      return { ok: true, state: { ...state, phase: "idle", pending: null } };
    }
    case "request": {
      if (!map || !state.position) return fail("Aucune carte publiée.");
      if (state.locked && !ctx.isGM) return fail("La navigation est verrouillée.");
      if (state.phase === "pending") return fail("Une demande est déjà en attente.");
      if (state.phase === "travelling") return fail(TRAVELLING);
      if (command.mapId !== map.id || command.mapRevision !== map.revision)
        return fail("La carte a changé : vérifiez la destination puis réessayez.");
      const resolved = resolveDestination(map, command.destination, false);
      if (typeof resolved === "string") return fail(resolved);
      if (samePoint(resolved.point, state.position.point))
        return fail("Le vaisseau est déjà à cette position.");
      return {
        ok: true,
        state: {
          ...state,
          phase: "pending",
          pending: {
            id: ctx.newId(),
            mapId: map.id,
            requesterId: ctx.userId,
            origin: state.position.point,
            destination: command.destination,
            resolvedDestination: resolved.point,
            createdAt: ctx.now,
            mapRevision: map.revision
          }
        }
      };
    }
    case "finalize": {
      const travel = state.travel;
      // Idempotent : un voyage déjà finalisé n'est jamais appliqué deux fois.
      if (!travel || travel.id !== command.travelId) return fail("Voyage déjà terminé.");
      if (!travelDue(travel, ctx.now)) return fail("Voyage en cours.");
      const stop =
        travel.outcome === "arrived"
          ? travel.destination
          : interpolate(travel.origin, travel.destination, travel.stopFraction);
      return {
        ok: true,
        state: {
          ...state,
          phase: "idle",
          travel: null,
          position: { mapId: travel.mapId, point: stop, headingDeg: travel.headingDeg }
        }
      };
    }
  }
}

/** Applique une commande à l'état ; l'état d'entrée n'est jamais modifié. */
export function applyCommand(state: PrivateState, command: Command, ctx: Context): Result {
  const result = apply(state, command, ctx);
  if (!result.ok) return result;
  const next = { ...result.state, revision: state.revision + 1 };
  const broken = invariantViolations(next);
  if (broken.length) return fail(`État incohérent : ${broken.join(", ")}`);
  return { ...result, state: next };
}
