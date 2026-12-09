import { describe, expect, it } from "vitest";
import {
  applyCommand,
  easeInOutSine,
  emptyState,
  invariantViolations,
  parseCommand,
  parseState,
  type Command,
  type PrivateState
} from "../../src/domain";
import { context, makeMap, player, publishedState } from "./fixture";

function ok(state: PrivateState, command: Command, ctx = context()) {
  const result = applyCommand(state, command, ctx);
  if (!result.ok) throw new Error(result.error);
  expect(invariantViolations(result.state)).toEqual([]);
  return result.state;
}
function ko(state: PrivateState, command: Command, ctx = context()) {
  const result = applyCommand(state, command, ctx);
  expect(result.ok).toBe(false);
  return result.ok ? "" : result.error;
}

const toKnown: Command = {
  action: "request",
  mapId: "map1",
  mapRevision: 0,
  destination: { kind: "poi", poiId: "known1" }
};

describe("bibliothèque et publication", () => {
  it("crée, sauvegarde et refuse une révision périmée", () => {
    let state = ok(emptyState(), { action: "saveMap", map: makeMap(), baseRevision: null });
    expect(state.maps[0].revision).toBe(0);
    state = ok(state, {
      action: "saveMap",
      map: { ...makeMap(), name: "Renommée" },
      baseRevision: 0
    });
    expect(state.maps[0]).toMatchObject({ name: "Renommée", revision: 1 });
    expect(ko(state, { action: "saveMap", map: makeMap(), baseRevision: 0 })).toMatch(/modifiée/);
  });

  it("duplique avec de nouveaux identifiants sans toucher l'original", () => {
    const state = publishedState();
    const before = structuredClone(state.maps[0]);
    const next = ok(state, { action: "duplicateMap", mapId: "map1", name: "Copie" });
    expect(next.maps).toHaveLength(2);
    const copy = next.maps[1];
    expect(copy.id).not.toBe("map1");
    expect(copy.name).toBe("Copie");
    expect(copy.pois.map((p) => p.discovery)).toEqual(before.pois.map((p) => p.discovery));
    expect(new Set([...copy.pois, ...before.pois].map((p) => p.id)).size).toBe(6);
    expect(next.maps[0]).toEqual(before);
    expect(next.activeMapId).toBe("map1");
  });

  it("refuse de supprimer la carte active", () => {
    expect(ko(publishedState(), { action: "deleteMap", mapId: "map1" })).toMatch(/Dépubliez/);
  });

  it("publie avec un placement manuel et dépublie", () => {
    let state = ok(emptyState(), { action: "saveMap", map: makeMap(), baseRevision: null });
    state = ok(state, { action: "publish", mapId: "map1", point: { x: 0.4, y: 0.4 } });
    expect(state.position).toEqual({ mapId: "map1", point: { x: 0.4, y: 0.4 }, headingDeg: 0 });
    state = ok(state, { action: "unpublish" });
    expect(state.activeMapId).toBeNull();
    expect(state.position).toBeNull();
  });

  it("réserve les commandes de gestion au MJ", () => {
    expect(ko(publishedState(), { action: "unpublish" }, player())).toMatch(/MJ/);
    expect(ko(publishedState(), { action: "setLock", locked: true }, player())).toMatch(/MJ/);
  });
});

describe("demandes de voyage", () => {
  it("accepte la première demande et refuse la suivante", () => {
    const state = ok(publishedState(), toKnown, player());
    expect(state.phase).toBe("pending");
    expect(state.pending).toMatchObject({
      requesterId: "player1",
      resolvedDestination: { x: 0.8, y: 0.5 }
    });
    expect(ko(state, toKnown, player({ userId: "player2" }))).toMatch(/déjà en attente/);
  });

  it("accepte un lieu détecté et refuse un lieu masqué", () => {
    ok(publishedState(), { ...toKnown, destination: { kind: "poi", poiId: "detect1" } }, player());
    expect(
      ko(publishedState(), { ...toKnown, destination: { kind: "poi", poiId: "hidden1" } }, player())
    ).toMatch(/indisponible/);
  });

  it("accepte un point libre, même sur un lieu masqué, sans le révéler", () => {
    const state = ok(
      publishedState(),
      { ...toKnown, destination: { kind: "point", point: { x: 0.3, y: 0.9 } } },
      player()
    );
    expect(state.maps[0].pois[2].discovery).toBe("hidden");
  });

  it("refuse verrouillage, carte ancienne et destination identique", () => {
    const locked = { ...publishedState(), locked: true };
    expect(ko(locked, toKnown, player())).toMatch(/verrouillée/);
    expect(ko(publishedState(), { ...toKnown, mapRevision: 3 }, player())).toMatch(/changé/);
    expect(
      ko(
        publishedState(),
        { ...toKnown, destination: { kind: "point", point: { x: 0.1, y: 0.5 } } },
        player()
      )
    ).toMatch(/déjà/);
  });

  it("rejette les intentions malformées", () => {
    for (const raw of [
      {
        action: "request",
        mapId: "map1",
        mapRevision: 0,
        destination: { kind: "point", point: { x: NaN, y: 0 } }
      },
      {
        action: "request",
        mapId: "map1",
        mapRevision: 0,
        destination: { kind: "point", point: { x: 2, y: 0 } }
      },
      {
        action: "request",
        mapId: "<script>",
        mapRevision: 0,
        destination: { kind: "poi", poiId: "a" }
      },
      { action: "approve", requestId: "r", danger: 6, dangerVisible: false },
      { action: "hack" },
      null
    ])
      expect(() => parseCommand(raw)).toThrow();
  });

  it("annulation par le demandeur ou le MJ, pas par un autre joueur", () => {
    const state = ok(publishedState(), toKnown, player());
    const requestId = state.pending!.id;
    expect(ko(state, { action: "cancel", requestId }, player({ userId: "player2" }))).toMatch(
      /demandeur/
    );
    expect(ok(state, { action: "cancel", requestId }, player()).phase).toBe("idle");
    expect(ok(state, { action: "cancel", requestId }).phase).toBe("idle");
  });

  it("refus : libère la demande sans déplacer le vaisseau", () => {
    const state = ok(publishedState(), toKnown, player());
    const result = applyCommand(
      state,
      { action: "refuse", requestId: state.pending!.id },
      context()
    );
    expect(result.ok && result.event).toEqual({ kind: "refused", requesterId: "player1" });
    expect(result.ok && result.state.position).toEqual(publishedState().position);
  });

  it("une demande devient caduque si le POI est masqué ou déplacé", () => {
    const state = ok(publishedState(), toKnown, player());
    const hidden = makeMap();
    hidden.pois[0].discovery = "hidden";
    expect(ok(state, { action: "saveMap", map: hidden, baseRevision: 0 }).phase).toBe("idle");
    expect(
      ok(state, { action: "movePoi", mapId: "map1", poiId: "known1", point: { x: 0.7, y: 0.7 } })
        .phase
    ).toBe("idle");
    expect(ok(state, { action: "setLock", locked: true }).phase).toBe("idle");
    expect(ok(state, { action: "moveShip", point: { x: 0.2, y: 0.2 } }).phase).toBe("idle");
  });
});

describe("voyages", () => {
  const depart = (danger: 0 | 1 | 2 | 3 | 4 | 5, dangerVisible = false): Command => ({
    action: "depart",
    destination: { kind: "poi", poiId: "known1" },
    danger,
    dangerVisible
  });

  it("N0 arrive exactement à destination après 3 s", () => {
    const ctx = context();
    const travelling = ok(publishedState(), depart(0), ctx);
    const travel = travelling.travel!;
    expect(travel).toMatchObject({ outcome: "arrived", stopFraction: 1, durationMs: 3000 });
    expect(travel.headingDeg).toBeCloseTo(90);
    expect(ko(travelling, { action: "finalize", travelId: travel.id }, ctx)).toMatch(/en cours/);
    const done = ok(
      travelling,
      { action: "finalize", travelId: travel.id },
      context({ now: travel.finishAt })
    );
    expect(done.position!.point).toEqual({ x: 0.8, y: 0.5 });
    expect(done.phase).toBe("idle");
    // Idempotence : une seconde finalisation est refusée.
    expect(ko(done, { action: "finalize", travelId: travel.id }, context({ now: 9e9 }))).toMatch(
      /terminé/
    );
  });

  it("N5 s'arrête à une position intermédiaire et permet un nouveau voyage", () => {
    const travelling = ok(publishedState(), depart(5), context({ random: () => 0.5 }));
    const travel = travelling.travel!;
    expect(travel.outcome).toBe("interrupted");
    expect(travel.stopFraction).toBeCloseTo(0.5);
    expect(travel.finishAt).toBeCloseTo(travel.startedAt + 1500);
    const done = ok(travelling, { action: "finalize", travelId: travel.id }, context({ now: 2e6 }));
    expect(done.position!.point.x).toBeCloseTo(0.45);
    const again = ok(done, depart(5));
    expect(again.travel!.origin.x).toBeCloseTo(0.45);
  });

  it("finalise un voyage après un redémarrage du serveur (horloge remise à zéro)", () => {
    const travelling = ok(publishedState(), depart(0), context({ now: 5_000_000 }));
    const travel = travelling.travel!;
    expect(
      ko(travelling, { action: "finalize", travelId: travel.id }, context({ now: 4_990_000 }))
    ).toMatch(/en cours/);
    const done = ok(
      travelling,
      { action: "finalize", travelId: travel.id },
      context({ now: 1_000 })
    );
    expect(done.phase).toBe("idle");
  });

  it("une interruption finit quand la courbe d'accélération atteint le point d'arrêt", () => {
    // random 0.1 : interrompu (N3), arrêt à 0.1 + 0.1 × 0.8 = 18 % du trajet.
    const ctx = context({ random: () => 0.1 });
    const travel = ok(publishedState(), depart(3), ctx).travel!;
    expect(travel.outcome).toBe("interrupted");
    expect(travel.stopFraction).toBeCloseTo(0.18);
    const t = (travel.finishAt - travel.startedAt) / travel.durationMs;
    expect(easeInOutSine(t)).toBeCloseTo(travel.stopFraction, 12);
    expect(t).toBeGreaterThan(travel.stopFraction);
  });

  it("le niveau n'est visible que si le MJ le demande", () => {
    expect(ok(publishedState(), depart(3)).travel!.visibleDanger).toBeNull();
    expect(ok(publishedState(), depart(3, true)).travel!.visibleDanger).toBe(3);
  });

  it("validation : fige la destination résolue côté autorité", () => {
    const pending = ok(publishedState(), toKnown, player());
    const travelling = ok(pending, {
      action: "approve",
      requestId: pending.pending!.id,
      danger: 2,
      dangerVisible: false
    });
    expect(travelling.travel!.destination).toEqual({ x: 0.8, y: 0.5 });
    expect(travelling.pending).toBeNull();
    expect(
      ko(travelling, {
        action: "approve",
        requestId: pending.pending!.id,
        danger: 0,
        dangerVisible: false
      })
    ).toMatch(/actualité/);
  });

  it("bloque les opérations concurrentes pendant le trajet", () => {
    const travelling = ok(publishedState(), depart(0));
    for (const command of [
      { action: "unpublish" },
      { action: "publish", mapId: "map1", point: { x: 0.5, y: 0.5 } },
      { action: "moveShip", point: { x: 0.5, y: 0.5 } },
      depart(0),
      toKnown
    ] as Command[])
      expect(ko(travelling, command, toKnown === command ? player() : context())).toBeTruthy();
    // Le verrouillage reste possible pendant le trajet.
    expect(ok(travelling, { action: "setLock", locked: true }).phase).toBe("travelling");
  });

  it("refuse un départ direct quand une demande est en attente", () => {
    const pending = ok(publishedState(), toKnown, player());
    expect(ko(pending, depart(0))).toMatch(/attente/);
  });
});

describe("état persistant", () => {
  it("relit un état valide et rejette un état incohérent", () => {
    const state = publishedState();
    expect(parseState(JSON.parse(JSON.stringify(state)))).toEqual(state);
    expect(parseState(undefined)).toEqual(emptyState());
    expect(() => parseState({ ...state, phase: "pending" })).toThrow();
    expect(() => parseState({ ...state, schemaVersion: 99 })).toThrow();
  });

  it("refuse les chemins dangereux", () => {
    const map = makeMap();
    for (const path of [
      "javascript:alert(1)",
      "https://evil.example/x.png",
      "//evil/x.png",
      'a"onerror=x'
    ])
      expect(() =>
        parseCommand({
          action: "saveMap",
          baseRevision: null,
          map: { ...map, background: { ...map.background, path } }
        })
      ).toThrow();
  });
});
