import {
  DANGERS,
  easeInOutSine,
  interpolate,
  interruptionChance,
  projectPublic,
  travelProgress,
  UNKNOWN_PLACE,
  type Danger,
  type Destination,
  type Point,
  type PrivateState,
  type PublicPoi,
  type TravelPrivate
} from "../domain";
import { serverNow } from "../services/navigation-service";
import { button, h, icon, iconButton } from "./dom";
import { DomApplication } from "./dom-application";
import { MapViewport, type Line, type MarkerSpec } from "./map-viewport";
import { isGM, userName, type NavContext } from "./context";
import { reducedMotion } from "./module-settings";
import { t } from "../i18n";

type Selection = { kind: "poi"; id: string } | { kind: "point"; point: Point } | null;

/** POI tel que le voit l'utilisateur courant (MJ : complet ; joueur : projection publique). */
interface ViewPoi {
  id: string;
  point: Point;
  size: number;
  logo: PublicPoi["logo"];
  label: string;
  name: string | null;
  description: string;
  illustration: string | null;
  discovery: "hidden" | "detected" | "known";
}

const SHIP_ID = "__ship";
const TARGET_ID = "__target";
const DEST_ID = "__destination";
const IMPACT_MS = 1200;
const DISCOVERY_LABEL = { hidden: "Masqué", detected: "Détecté", known: "Connu" } as const;

export const dangerLabel = (danger: Danger) =>
  `N${danger} · ${t("{chance} % d'incident", { chance: interruptionChance(danger) })}`;

/** Libellés de lieu calculés par le domaine (en français) : traduits à l'affichage. */
export function placeLabel(label: string): string {
  if (label === UNKNOWN_PLACE) return t(UNKNOWN_PLACE);
  const free = /^Point libre \((\d+) %, (\d+) %\)$/.exec(label);
  return free ? t("Point libre ({x} %, {y} %)", { x: free[1]!, y: free[2]! }) : label;
}

function dangerControls(prefix: string) {
  const select = h(
    "select",
    { name: `${prefix}-danger`, "aria-label": t("Niveau de danger") },
    ...DANGERS.map((d) => h("option", { value: d, text: dangerLabel(d) }))
  );
  const visible = h("input", { type: "checkbox", name: `${prefix}-visible` });
  const label = h("label", { class: "ngn-check" }, visible, t("Risque visible"));
  return { select, visible, wrap: h("div", { class: "ngn-danger" }, select, label) };
}

export class GalaxyNavigator extends DomApplication {
  #viewport: MapViewport | null = null;
  #selection: Selection = null;
  #mapId: string | null = null;
  #frame = 0;
  #animatedTravel: string | null = null;
  #impactTimer: ReturnType<typeof setTimeout> | undefined;
  /** Voyage interrompu dont l'onde d'impact n'a pas encore été jouée. */
  #impactDue = false;
  #els!: {
    title: HTMLElement;
    gmTools: HTMLElement;
    lock: HTMLButtonElement;
    side: HTMLElement;
    sheet: HTMLElement;
    status: HTMLElement;
  };

  constructor(readonly ctx: NavContext) {
    super({
      position: {
        width: Math.round(window.innerWidth * 0.9),
        height: Math.round(window.innerHeight * 0.9),
        left: Math.round(window.innerWidth * 0.05),
        top: Math.round(window.innerHeight * 0.05)
      }
    });
  }

  override get title() {
    return t("Navigation galactique");
  }

  static override DEFAULT_OPTIONS = {
    id: "ngn-navigator",
    classes: ["ngn", "ngn-navigator"],
    window: { title: "Navigation galactique", icon: "fa-solid fa-satellite", resizable: true }
  };

  protected override build(content: HTMLElement): void {
    const viewport = new MapViewport({
      onSelect: (id) => this.#onSelect(id),
      onPick: (point) => this.#select({ kind: "point", point }),
      onDragEnd: (id, point) => this.#onDrag(id, point),
      onCenterRequest: () => this.centerOnShip()
    });
    this.#viewport = viewport;
    const title = h("h2", { class: "ngn-nav__title" });
    const lock = iconButton("lock", "fa-solid fa-lock-open", t("Verrouiller la navigation"));
    const gmTools = h(
      "div",
      { class: "ngn-toolbar__group" },
      lock,
      iconButton("edit", "fa-solid fa-pen-ruler", t("Éditer la carte")),
      iconButton("manager", "fa-solid fa-layer-group", t("Cartes galactiques"))
    );
    const toolbar = h(
      "header",
      { class: "ngn-toolbar" },
      title,
      h(
        "div",
        { class: "ngn-toolbar__group" },
        iconButton("center", "fa-solid fa-crosshairs", t("Centrer sur le vaisseau (C)")),
        iconButton("zoomOut", "fa-solid fa-minus", t("Dézoomer (−)")),
        iconButton("zoomIn", "fa-solid fa-plus", t("Zoomer (+)")),
        iconButton("fit", "fa-solid fa-expand", t("Ajuster à la fenêtre (0)"))
      ),
      gmTools
    );
    const sheet = h("div", { class: "ngn-sheet" });
    const side = h("aside", { class: "ngn-side", "aria-live": "polite" }, sheet);
    const status = h("footer", { class: "ngn-status", role: "status" });
    content.append(
      h(
        "div",
        { class: "ngn-nav" },
        toolbar,
        h("div", { class: "ngn-nav__main" }, viewport.root, side),
        status
      )
    );
    this.#els = { title, gmTools, lock, side, sheet, status };
    content.addEventListener("click", (event) => this.#onClick(event));
    content.addEventListener("change", (event) => {
      const target = event.target as HTMLElement;
      if (target.matches("select, input")) target.dataset.touched = "true";
    });
  }

  protected override teardown(): void {
    cancelAnimationFrame(this.#frame);
    clearTimeout(this.#impactTimer);
    this.#impactDue = false;
    this.#frame = 0;
    this.#animatedTravel = null;
    this.#viewport?.destroy();
    this.#viewport = null;
    this.#mapId = null;
  }

  centerOnShip(): void {
    const position = this.ctx.state().position;
    if (position) this.#viewport?.centerOn(position.point);
  }

  // ---- données ------------------------------------------------------------------------

  #view(state: PrivateState) {
    if (isGM()) {
      const map = state.maps.find(({ id }) => id === state.activeMapId) ?? null;
      const pois: ViewPoi[] = (map?.pois ?? []).map((poi) => ({
        id: poi.id,
        point: poi.position,
        size: poi.markerSize,
        logo: poi.logo,
        label: poi.name,
        name: poi.name,
        description: poi.description,
        illustration: poi.illustration,
        discovery: poi.discovery
      }));
      return {
        map: map && {
          id: map.id,
          name: map.name,
          revision: map.revision,
          background: map.background
        },
        pois
      };
    }
    const pub = projectPublic(state);
    const map = pub.activeMap;
    const pois: ViewPoi[] = (map?.pois ?? []).map((poi) =>
      poi.discovery === "known"
        ? {
            id: poi.id,
            point: poi.position,
            size: poi.markerSize,
            logo: poi.logo,
            label: poi.name,
            name: poi.name,
            description: poi.description,
            illustration: poi.illustration,
            discovery: "known"
          }
        : {
            id: poi.id,
            point: poi.position,
            size: poi.markerSize,
            logo: poi.logo,
            label: t(UNKNOWN_PLACE),
            name: null,
            description: "",
            illustration: null,
            discovery: "detected"
          }
    );
    return {
      map: map && {
        id: map.id,
        name: map.name,
        revision: map.revision,
        background: map.background
      },
      pois
    };
  }

  protected override update(): void {
    const viewport = this.#viewport;
    if (!viewport) return;
    const state = this.ctx.state();
    const gm = isGM();
    const { map, pois } = this.#view(state);
    if (map?.id !== this.#mapId) {
      this.#mapId = map?.id ?? null;
      this.#selection = null;
    }
    this.#els.title.textContent = map?.name ?? t("Aucune carte publiée");
    this.#els.gmTools.hidden = !gm;
    this.#els.lock.setAttribute("aria-pressed", String(state.locked));
    const lockLabel = state.locked
      ? t("Déverrouiller la navigation")
      : t("Verrouiller la navigation");
    this.#els.lock.setAttribute("aria-label", lockLabel);
    this.#els.lock.dataset.tooltip = lockLabel;
    this.#els.lock.querySelector("i")!.className = state.locked
      ? "fa-solid fa-lock"
      : "fa-solid fa-lock-open";
    this.#els.lock.classList.toggle("ngn-warning", state.locked);
    viewport.setBackground(map?.background ?? null);

    // La sélection d'un POI disparu ou masqué est abandonnée.
    const selection = this.#selection;
    if (selection?.kind === "poi" && !pois.some(({ id }) => id === selection.id))
      this.#selection = null;

    const travelling = state.phase === "travelling";
    const markers: MarkerSpec[] = pois.map((poi) => ({
      id: poi.id,
      point: poi.point,
      size: poi.size,
      logo: poi.logo,
      label: gm ? `${poi.label} (${t(DISCOVERY_LABEL[poi.discovery])})` : poi.label,
      kind: "poi",
      className: `is-${poi.discovery}`,
      draggable: gm && !travelling,
      selected: this.#selection?.kind === "poi" && this.#selection.id === poi.id
    }));
    if (this.#selection?.kind === "point")
      markers.push({
        id: TARGET_ID,
        point: this.#selection.point,
        size: 22,
        logo: null,
        label: t("Destination choisie"),
        kind: "target"
      });
    if (state.travel)
      markers.push({
        id: DEST_ID,
        point: state.travel.destination,
        size: 30,
        logo: null,
        label: t("Destination du voyage"),
        kind: "target",
        className: "is-travel-destination"
      });
    if (state.position)
      markers.push({
        id: SHIP_ID,
        // Pendant un trajet, un rafraîchissement ne doit pas ramener le vaisseau au départ.
        point: state.travel ? this.#travelPoint(state.travel).point : state.position.point,
        size: 44,
        logo: state.ship.logo,
        label: state.ship.name,
        kind: "ship",
        rotation: state.position.headingDeg,
        draggable: gm && !travelling
      });
    viewport.setMarkers(markers);
    this.#updateLines(state);
    this.#renderSheet(state, pois);
    this.#renderStatus(state);
    this.#animate(state);
  }

  #targetPoint(pois: ViewPoi[]): Point | null {
    const s = this.#selection;
    if (s?.kind === "point") return s.point;
    if (s?.kind === "poi") return pois.find(({ id }) => id === s.id)?.point ?? null;
    return null;
  }

  #updateLines(state: PrivateState): void {
    const lines: Line[] = [];
    if (state.travel) {
      // Parcouru en trait plein, reste en pointillés qui défilent.
      const { point } = this.#travelPoint(state.travel);
      lines.push(
        { from: point, to: state.travel.destination, className: "ngn-line ngn-line--travel" },
        { from: state.travel.origin, to: point, className: "ngn-line ngn-line--done" }
      );
    } else if (state.position) {
      const target = this.#targetPoint(this.#view(state).pois);
      if (target)
        lines.push({
          from: state.position.point,
          to: target,
          className: "ngn-line ngn-line--plan"
        });
    }
    this.#viewport?.setLines(lines);
  }

  // ---- animation ----------------------------------------------------------------------

  /**
   * Position affichée : accélération et décélération douces, arrêt pile au point prévu (la
   * finalisation de l'autorité arrive à finishAt, calculé sur la même courbe : aucun saut).
   */
  #travelPoint(travel: TravelPrivate): { point: Point; stopped: boolean } {
    const fraction = Math.min(
      easeInOutSine(travelProgress(travel.startedAt, travel.durationMs, serverNow())),
      travel.stopFraction
    );
    return {
      point: interpolate(travel.origin, travel.destination, fraction),
      stopped: fraction >= travel.stopFraction
    };
  }

  #animate(state: PrivateState): void {
    const travel = state.travel;
    if (!travel) {
      // Finalisation reçue avant la dernière image (images sautées) : l'onde a quand même lieu.
      if (this.#impactDue && this.#viewport) this.#impact(this.#viewport);
      cancelAnimationFrame(this.#frame);
      this.#frame = 0;
      this.#animatedTravel = null;
      this.#viewport?.toggleMarkerClass(SHIP_ID, "is-moving", false);
      return;
    }
    // Une seule boucle (et une seule onde d'impact) par voyage ; teardown remet à zéro.
    if (this.#animatedTravel === travel.id) return;
    this.#animatedTravel = travel.id;
    this.#impactDue = travel.outcome === "interrupted";
    // Toujours animé, même avec prefers-reduced-motion : le déplacement est l'information.
    // Seuls les effets décoratifs (halo, pulsations, onde) sont coupés par la feuille de style.
    const step = () => {
      const current = this.ctx.state().travel;
      const viewport = this.#viewport;
      if (!current || current.id !== travel.id || !viewport) {
        this.#frame = 0;
        return;
      }
      const { point, stopped } = this.#travelPoint(current);
      viewport.moveMarker(SHIP_ID, point, current.headingDeg);
      this.#updateLines(this.ctx.state());
      viewport.toggleMarkerClass(SHIP_ID, "is-moving", !stopped);
      if (stopped) {
        this.#frame = 0;
        if (current.outcome === "interrupted") this.#impact(viewport);
        return;
      }
      this.#frame = requestAnimationFrame(step);
    };
    this.#frame = requestAnimationFrame(step);
  }

  /** Onde rouge brève sur le vaisseau à l'arrêt d'un voyage interrompu (avant l'alerte). */
  #impact(viewport: MapViewport): void {
    this.#impactDue = false;
    if (reducedMotion()) return;
    viewport.toggleMarkerClass(SHIP_ID, "is-impact", true);
    clearTimeout(this.#impactTimer);
    this.#impactTimer = setTimeout(
      () => this.#viewport?.toggleMarkerClass(SHIP_ID, "is-impact", false),
      IMPACT_MS
    );
  }

  // ---- fiche latérale -----------------------------------------------------------------

  #renderSheet(state: PrivateState, pois: ViewPoi[]): void {
    const gm = isGM();
    const s = this.#selection;
    const poi = s?.kind === "poi" ? pois.find(({ id }) => id === s.id) : undefined;
    const sheet = this.#els.sheet;
    this.#els.side.classList.toggle("is-collapsed", !s);
    // Ne pas reconstruire la fiche si rien n'a changé (préserve le focus et les choix du MJ).
    const key = JSON.stringify([
      s,
      poi,
      state.phase,
      state.locked,
      state.position?.point,
      gm,
      !!game.users?.activeGM
    ]);
    if (sheet.dataset.key === key) return;
    const previous = sheet.querySelector<HTMLSelectElement>("select[name='depart-danger']");
    const previousVisible = sheet.querySelector<HTMLInputElement>("input[name='depart-visible']");
    sheet.dataset.key = key;
    if (!s) return void sheet.replaceChildren();

    const parts: (Node | null)[] = [];
    if (poi) {
      if (poi.illustration && (gm || poi.discovery === "known"))
        parts.push(h("img", { class: "ngn-sheet__art", src: poi.illustration, alt: "" }));
      parts.push(
        h("h3", {
          class: "ngn-sheet__name",
          text: gm ? (poi.name ?? "") : (poi.name ?? t(UNKNOWN_PLACE))
        })
      );
      if (gm)
        parts.push(
          h("p", {
            class: `ngn-badge is-${poi.discovery}`,
            text: t(DISCOVERY_LABEL[poi.discovery])
          })
        );
      if ((gm || poi.discovery === "known") && poi.description)
        parts.push(h("p", { class: "ngn-sheet__description", text: poi.description }));
    } else if (s.kind === "point") {
      parts.push(h("h3", { class: "ngn-sheet__name", text: t("Point libre") }));
      parts.push(
        h("p", {
          class: "ngn-muted",
          text: `${Math.round(s.point.x * 100)} %, ${Math.round(s.point.y * 100)} %`
        })
      );
    }

    const reason = this.#travelBlocker(state);
    const label = s.kind === "point" ? t("Voyager vers ce point") : t("Voyager vers");
    if (gm) {
      const controls = dangerControls("depart");
      if (previous) controls.select.value = previous.value;
      if (previousVisible) controls.visible.checked = previousVisible.checked;
      parts.push(
        h(
          "div",
          { class: "ngn-sheet__actions" },
          controls.wrap,
          button("depart", label, "fa-solid fa-route", {
            disabled: !!reason,
            "data-tooltip": reason ?? undefined
          })
        )
      );
    } else {
      parts.push(
        h(
          "div",
          { class: "ngn-sheet__actions" },
          button("request", label, "fa-solid fa-route", {
            disabled: !!reason,
            "data-tooltip": reason ?? undefined
          })
        )
      );
    }
    if (reason) parts.push(h("p", { class: "ngn-muted", text: reason }));
    sheet.replaceChildren(...parts.filter((p): p is Node => !!p));
  }

  #travelBlocker(state: PrivateState): string | null {
    if (!game.users?.activeGM) return t("Aucun MJ connecté.");
    if (!state.position) return t("Aucune carte publiée.");
    if (state.locked && !isGM()) return t("La navigation est verrouillée.");
    if (state.phase === "pending") return t("Une demande est déjà en attente.");
    if (state.phase === "travelling") return t("Voyage en cours.");
    return null;
  }

  // ---- barre d'état -------------------------------------------------------------------

  #renderStatus(state: PrivateState): void {
    const gm = isGM();
    const status = this.#els.status;
    const pending = state.pending;
    const travel = state.travel;
    const key = JSON.stringify([
      state.phase,
      pending?.id,
      pending && projectPublic(state).pending?.destinationLabel,
      travel?.id,
      state.locked,
      gm,
      !!game.users?.activeGM
    ]);
    if (status.dataset.key === key) return;
    status.dataset.key = key;
    status.dataset.phase = state.phase;
    const parts: Node[] = [];
    if (state.locked)
      parts.push(
        h(
          "span",
          { class: "ngn-pill ngn-pill--warning" },
          icon("fa-solid fa-lock"),
          t("Navigation verrouillée")
        )
      );
    if (!game.users?.activeGM)
      parts.push(
        h("span", {
          class: "ngn-pill ngn-pill--warning",
          text: t("Aucun MJ connecté : demandes impossibles")
        })
      );
    if (state.phase === "idle") parts.push(h("span", { text: t("Vaisseau à l'arrêt.") }));
    if (pending) {
      const label = projectPublic(state).pending!.destinationLabel;
      parts.push(
        h(
          "span",
          { class: "ngn-pill ngn-pill--request" },
          icon("fa-solid fa-hourglass-half"),
          t("{who} demande un voyage vers {place}", {
            who: userName(pending.requesterId),
            place: placeLabel(label)
          })
        )
      );
      if (gm) {
        const controls = dangerControls("approve");
        parts.push(
          controls.wrap,
          button("approve", t("Autoriser"), "fa-solid fa-check"),
          button("refuse", t("Refuser"), "fa-solid fa-xmark", { class: "ngn-danger" })
        );
      } else if (pending.requesterId === game.user?.id)
        parts.push(button("cancel", t("Annuler la demande"), "fa-solid fa-xmark"));
      else parts.push(h("span", { class: "ngn-muted", text: t("En attente du MJ.") }));
    }
    if (travel) {
      const shown: Danger | null = gm ? travel.danger : travel.visibleDanger;
      parts.push(
        h(
          "span",
          { class: "ngn-pill ngn-pill--travel" },
          icon("fa-solid fa-route"),
          t("Voyage en cours…")
        )
      );
      if (shown !== null)
        parts.push(
          h("span", {
            class: "ngn-pill",
            text: `${t("Risque {level}", { level: dangerLabel(shown) })}${gm && travel.visibleDanger === null ? ` ${t("(masqué)")}` : ""}`
          })
        );
    }
    status.replaceChildren(...parts);
  }

  // ---- actions ------------------------------------------------------------------------

  #select(selection: Selection): void {
    this.#selection = selection;
    this.update();
  }

  #onSelect(id: string): void {
    if (id === SHIP_ID) {
      this.#selection = null;
      this.centerOnShip();
      this.update();
      return;
    }
    if (id === TARGET_ID || id === DEST_ID) return;
    this.#select({ kind: "poi", id });
  }

  #onDrag(id: string, point: Point): void {
    const state = this.ctx.state();
    if (id === SHIP_ID) void this.ctx.run({ action: "moveShip", point }).then(() => this.update());
    else if (state.activeMapId && id !== TARGET_ID && id !== DEST_ID)
      void this.ctx
        .run({ action: "movePoi", mapId: state.activeMapId, poiId: id, point })
        .then(() => this.update());
  }

  #destination(): Destination | null {
    const s = this.#selection;
    if (s?.kind === "poi") return { kind: "poi", poiId: s.id };
    if (s?.kind === "point") return { kind: "point", point: s.point };
    return null;
  }

  /** Boutons +/− : zoom centré sur le lieu ou point choisi, sinon sur le centre de la vue. */
  #zoomOnSelection(factor: number): void {
    const viewport = this.#viewport;
    if (!viewport) return;
    const target = this.#targetPoint(this.#view(this.ctx.state()).pois);
    if (!target) return viewport.zoomBy(factor);
    const { x, y } = viewport.toScreen(target);
    viewport.zoomBy(factor, x, y);
  }

  #onClick(event: MouseEvent): void {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-action]");
    if (!target || target.disabled) return;
    const state = this.ctx.state();
    const read = (prefix: string) => ({
      danger: Number(
        this.element.querySelector<HTMLSelectElement>(`select[name='${prefix}-danger']`)?.value ?? 0
      ) as Danger,
      dangerVisible:
        this.element.querySelector<HTMLInputElement>(`input[name='${prefix}-visible']`)?.checked ??
        false
    });
    switch (target.dataset.action) {
      case "center":
        return this.centerOnShip();
      case "zoomIn":
        return this.#zoomOnSelection(1.25);
      case "zoomOut":
        return this.#zoomOnSelection(0.8);
      case "fit":
        return this.#viewport?.fit();
      case "lock":
        void this.ctx.run({ action: "setLock", locked: !state.locked });
        return;
      case "edit":
        if (state.activeMapId) this.ctx.openEditor(state.activeMapId);
        return;
      case "manager":
        return this.ctx.openManager();
      case "request": {
        const destination = this.#destination();
        const map = state.maps.find(({ id }) => id === state.activeMapId);
        if (!destination || !map) return;
        void this.ctx
          .run({ action: "request", mapId: map.id, mapRevision: map.revision, destination })
          .then((ok) => {
            if (ok) this.#select(null);
          });
        return;
      }
      case "depart": {
        const destination = this.#destination();
        if (!destination) return;
        void this.ctx.run({ action: "depart", destination, ...read("depart") }).then((ok) => {
          if (ok) this.#select(null);
        });
        return;
      }
      case "approve":
        if (state.pending)
          void this.ctx.run({ action: "approve", requestId: state.pending.id, ...read("approve") });
        return;
      case "refuse":
        if (state.pending) void this.ctx.run({ action: "refuse", requestId: state.pending.id });
        return;
      case "cancel":
        if (state.pending) void this.ctx.run({ action: "cancel", requestId: state.pending.id });
        return;
    }
  }
}
