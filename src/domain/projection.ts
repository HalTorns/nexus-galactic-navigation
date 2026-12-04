import { UNKNOWN_PLACE } from "./constants";
import type {
  Destination,
  GalacticMap,
  PointOfInterest,
  PrivateState,
  PublicPoi,
  PublicState,
  TravelPublic
} from "./types";

const copyPoint = ({ x, y }: { x: number; y: number }) => ({ x, y });
const copyLogo = (logo: PointOfInterest["logo"]): PointOfInterest["logo"] =>
  logo.kind === "builtin" ? { kind: "builtin", key: logo.key } : { kind: "image", path: logo.path };

/** Projection d'un POI pour les joueurs : liste blanche explicite, jamais de spread. */
export function publicPoi(poi: PointOfInterest): PublicPoi | null {
  if (poi.discovery === "hidden") return null;
  const base = {
    id: poi.id,
    logo: copyLogo(poi.logo),
    markerSize: poi.markerSize,
    position: copyPoint(poi.position)
  };
  if (poi.discovery === "detected") return { ...base, discovery: "detected" };
  return {
    ...base,
    discovery: "known",
    name: poi.name,
    description: poi.description,
    illustration: poi.illustration
  };
}

export function destinationLabel(map: GalacticMap | undefined, destination: Destination): string {
  if (destination.kind === "point")
    return `Point libre (${Math.round(destination.point.x * 100)} %, ${Math.round(destination.point.y * 100)} %)`;
  const poi = map?.pois.find(({ id }) => id === destination.poiId);
  return poi?.discovery === "known" ? poi.name : UNKNOWN_PLACE;
}

export function publicTravel(travel: PrivateState["travel"]): TravelPublic | null {
  if (!travel) return null;
  return {
    id: travel.id,
    mapId: travel.mapId,
    origin: copyPoint(travel.origin),
    destination: copyPoint(travel.destination),
    startedAt: travel.startedAt,
    durationMs: travel.durationMs,
    headingDeg: travel.headingDeg,
    visibleDanger: travel.visibleDanger
  };
}

export function projectPublic(state: PrivateState): PublicState {
  const map = state.maps.find(({ id }) => id === state.activeMapId);
  return {
    revision: state.revision,
    activeMap: map
      ? {
          id: map.id,
          name: map.name,
          revision: map.revision,
          background: map.background
            ? {
                path: map.background.path,
                width: map.background.width,
                height: map.background.height
              }
            : null,
          pois: map.pois.flatMap((poi) => publicPoi(poi) ?? [])
        }
      : null,
    locked: state.locked,
    ship: { name: state.ship.name, logo: copyLogo(state.ship.logo) },
    position: state.position
      ? {
          mapId: state.position.mapId,
          point: copyPoint(state.position.point),
          headingDeg: state.position.headingDeg
        }
      : null,
    phase: state.phase,
    pending: state.pending
      ? {
          id: state.pending.id,
          requesterId: state.pending.requesterId,
          destinationLabel: destinationLabel(map, state.pending.destination)
        }
      : null,
    travel: publicTravel(state.travel)
  };
}
