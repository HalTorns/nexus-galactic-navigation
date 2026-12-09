import type { Point } from "../domain";
import { button, h } from "./dom";
import { DomApplication } from "./dom-application";
import type { NavContext } from "./context";
import { MapViewport, type MarkerSpec } from "./map-viewport";
import { t } from "../i18n";

const SHIP_ID = "__ship";
const START_ID = "__start";

/** Prévisualisation privée : le MJ place le vaisseau avant de publier (aucune restauration auto). */
export class ShipPlacement extends DomApplication {
  #point: Point | null = null;
  #viewport: MapViewport | null = null;
  #confirm!: HTMLButtonElement;

  constructor(
    readonly ctx: NavContext,
    readonly mapId: string
  ) {
    super({
      position: {
        width: Math.round(window.innerWidth * 0.8),
        height: Math.round(window.innerHeight * 0.8),
        left: Math.round(window.innerWidth * 0.1),
        top: Math.round(window.innerHeight * 0.1)
      }
    });
  }

  override get title() {
    return t("Placer le vaisseau");
  }

  static override DEFAULT_OPTIONS = {
    id: "ngn-placement",
    classes: ["ngn", "ngn-placement"],
    window: { title: "Placer le vaisseau", icon: "fa-solid fa-satellite-dish", resizable: true }
  };

  protected override build(content: HTMLElement): void {
    const viewport = new MapViewport({
      onPick: (point) => this.#place(point),
      onSelect: (id) => {
        const start = this.#map()?.defaultPosition;
        if (id === START_ID && start) this.#place(start);
      },
      onDragEnd: (id, point) => id === SHIP_ID && this.#place(point),
      onCenterRequest: () => viewport.fit()
    });
    this.#viewport = viewport;
    this.#confirm = button("confirm", t("Publier avec cette position"), "fa-solid fa-check", {
      class: "ngn-primary"
    });
    const start = this.#map()?.defaultPosition;
    content.append(
      h(
        "div",
        { class: "ngn-nav" },
        h(
          "header",
          { class: "ngn-toolbar" },
          h("p", {
            class: "ngn-muted",
            text: t(
              "Cliquez sur la carte pour placer le vaisseau, puis confirmez. Rien n'est publié avant confirmation."
            )
          })
        ),
        h("div", { class: "ngn-nav__main" }, viewport.root),
        h(
          "footer",
          { class: "ngn-status" },
          start
            ? button("useStart", t("Utiliser le point de départ"), "fa-solid fa-flag-checkered")
            : null,
          button("cancel", t("Annuler"), "fa-solid fa-xmark"),
          this.#confirm
        )
      )
    );
    content.addEventListener("click", (event) => {
      const action = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-action]")
        ?.dataset.action;
      if (action === "cancel") void this.close();
      if (action === "useStart" && start) this.#place(start);
      if (action === "confirm" && this.#point)
        void this.ctx
          .run({ action: "publish", mapId: this.mapId, point: this.#point })
          .then((ok) => {
            if (!ok) return;
            void this.close();
            this.ctx.openNavigator();
          });
    });
  }

  protected override teardown(): void {
    this.#viewport?.destroy();
    this.#viewport = null;
  }

  #map() {
    return this.ctx.state().maps.find(({ id }) => id === this.mapId);
  }

  #place(point: Point): void {
    this.#point = point;
    this.update();
  }

  protected override update(): void {
    const map = this.#map();
    const viewport = this.#viewport;
    if (!viewport) return;
    if (!map) return void this.close();
    if (this.window.title)
      this.window.title.textContent = t("Placer le vaisseau : {name}", { name: map.name });
    viewport.setBackground(map.background);
    const state = this.ctx.state();
    const markers: MarkerSpec[] = map.pois.map((poi) => ({
      id: poi.id,
      point: poi.position,
      size: poi.markerSize,
      logo: poi.logo,
      label: poi.name,
      kind: "poi",
      className: `is-${poi.discovery}`
    }));
    if (map.defaultPosition)
      markers.push({
        id: START_ID,
        point: map.defaultPosition,
        size: 28,
        logo: null,
        label: t("Point de départ proposé (cliquer pour l'utiliser)"),
        kind: "start"
      });
    if (this.#point)
      markers.push({
        id: SHIP_ID,
        point: this.#point,
        size: 44,
        logo: state.ship.logo,
        label: state.ship.name,
        kind: "ship",
        rotation: 0,
        draggable: true
      });
    viewport.setMarkers(markers);
    this.#confirm.disabled = !this.#point || state.phase === "travelling";
  }
}
