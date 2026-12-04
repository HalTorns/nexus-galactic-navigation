export type Id = string;
export type Point = Readonly<{ x: number; y: number }>;
export type Discovery = "hidden" | "detected" | "known";
export type Danger = 0 | 1 | 2 | 3 | 4 | 5;
export type Logo = { kind: "builtin"; key: string } | { kind: "image"; path: string };

export interface PointOfInterest {
  id: Id;
  name: string;
  logo: Logo;
  markerSize: number;
  position: Point;
  description: string;
  illustration: string | null;
  discovery: Discovery;
}

export interface MapBackground {
  path: string;
  /** Dimensions naturelles de l'image, mesurées par l'éditeur. */
  width: number;
  height: number;
}

export interface GalacticMap {
  id: Id;
  name: string;
  background: MapBackground | null;
  defaultPosition: Point | null;
  pois: PointOfInterest[];
  revision: number;
}

export interface PlayerShip {
  name: string;
  logo: Logo;
}

export interface ShipPosition {
  mapId: Id;
  point: Point;
  headingDeg: number;
}

export type Destination = { kind: "poi"; poiId: Id } | { kind: "point"; point: Point };

export interface TravelRequest {
  id: Id;
  mapId: Id;
  requesterId: Id;
  origin: Point;
  destination: Destination;
  resolvedDestination: Point;
  createdAt: number;
  mapRevision: number;
}

export interface TravelPublic {
  id: Id;
  mapId: Id;
  origin: Point;
  destination: Point;
  startedAt: number;
  durationMs: number;
  headingDeg: number;
  visibleDanger: Danger | null;
}

export interface TravelPrivate extends TravelPublic {
  danger: Danger;
  outcome: "arrived" | "interrupted";
  /** 1 si arrivée, strictement entre 0 et 1 sinon. */
  stopFraction: number;
  finishAt: number;
}

export type Phase = "idle" | "pending" | "travelling";

export interface PrivateState {
  schemaVersion: number;
  revision: number;
  maps: GalacticMap[];
  activeMapId: Id | null;
  locked: boolean;
  ship: PlayerShip;
  position: ShipPosition | null;
  phase: Phase;
  pending: TravelRequest | null;
  travel: TravelPrivate | null;
}

export type PublicPoi =
  | { id: Id; discovery: "detected"; logo: Logo; markerSize: number; position: Point }
  | {
      id: Id;
      discovery: "known";
      logo: Logo;
      markerSize: number;
      position: Point;
      name: string;
      description: string;
      illustration: string | null;
    };

export interface PublicState {
  revision: number;
  activeMap: {
    id: Id;
    name: string;
    revision: number;
    background: MapBackground | null;
    pois: PublicPoi[];
  } | null;
  locked: boolean;
  ship: PlayerShip;
  position: ShipPosition | null;
  phase: Phase;
  pending: { id: Id; requesterId: Id; destinationLabel: string } | null;
  travel: TravelPublic | null;
}
