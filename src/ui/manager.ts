import { findIcon, SHIP_ICONS, type Logo } from "../domain";
import { button, confirmTwice, h, iconButton, logoElement, notifyError } from "./dom";
import { DomApplication } from "./dom-application";
import type { NavContext } from "./context";
import { pickImage } from "./pickers";
import { t } from "../i18n";

/** Galaxy Manager (MJ) : bibliothèque de cartes, publication, vaisseau commun, verrouillage. */
export class GalaxyManager extends DomApplication {
  #els!: {
    list: HTMLElement;
    shipName: HTMLInputElement;
    shipIcon: HTMLSelectElement;
    shipPreview: HTMLElement;
    lock: HTMLButtonElement;
  };

  constructor(readonly ctx: NavContext) {
    super({
      position: {
        width: Math.min(560, window.innerWidth - 40),
        height: Math.min(720, window.innerHeight - 40)
      }
    });
  }

  override get title() {
    return t("Cartes galactiques");
  }

  static override DEFAULT_OPTIONS = {
    id: "ngn-manager",
    classes: ["ngn", "ngn-manager"],
    window: { title: "Cartes galactiques", icon: "fa-solid fa-layer-group", resizable: true }
  };

  protected override build(content: HTMLElement): void {
    const shipName = h("input", {
      type: "text",
      name: "shipName",
      maxlength: 120,
      "aria-label": t("Nom du vaisseau")
    });
    const shipIcon = h(
      "select",
      { name: "shipIcon", "aria-label": t("Logo du vaisseau") },
      ...SHIP_ICONS.map((i) => h("option", { value: i.key, text: t(i.label) })),
      h("option", { value: "__image", text: t("Image…") })
    );
    const shipPreview = h("span", { class: "ngn-ship-preview" });
    const lock = button("lock", t("Verrouiller"), "fa-solid fa-lock-open");
    const list = h("ol", { class: "ngn-map-list" });
    content.append(
      h(
        "div",
        { class: "ngn-manager__body" },
        h(
          "div",
          { class: "ngn-manager__top" },
          button("create", t("Nouvelle carte"), "fa-solid fa-plus"),
          button("navigator", t("Navigation"), "fa-solid fa-satellite"),
          lock
        ),
        h(
          "section",
          { class: "ngn-card ngn-ship" },
          h("h3", { text: t("Vaisseau commun") }),
          h(
            "div",
            { class: "ngn-ship__row" },
            shipPreview,
            shipName,
            shipIcon,
            iconButton("shipImage", "fa-solid fa-image", t("Choisir une image pour le logo"))
          )
        ),
        list
      )
    );
    this.#els = { list, shipName, shipIcon, shipPreview, lock };
    content.addEventListener("click", (event) => void this.#onClick(event).catch(notifyError));
    shipName.addEventListener("change", () => void this.#saveShip({ name: shipName.value }));
    shipIcon.addEventListener("change", () => {
      if (shipIcon.value === "__image") void this.#pickShipImage();
      else void this.#saveShip({ logo: { kind: "builtin", key: shipIcon.value } });
    });
  }

  protected override update(): void {
    const state = this.ctx.state();
    const { list, shipName, shipIcon, shipPreview, lock } = this.#els;
    if (document.activeElement !== shipName) shipName.value = state.ship.name;
    shipIcon.value =
      state.ship.logo.kind === "builtin" && findIcon(SHIP_ICONS, state.ship.logo.key)
        ? state.ship.logo.key
        : "__image";
    shipPreview.replaceChildren(logoElement(state.ship.logo, true));
    lock.replaceChildren(
      h("i", {
        class: state.locked ? "fa-solid fa-lock" : "fa-solid fa-lock-open",
        "aria-hidden": "true"
      }),
      state.locked ? t("Déverrouiller") : t("Verrouiller")
    );
    lock.classList.toggle("ngn-warning", state.locked);
    lock.setAttribute("aria-pressed", String(state.locked));
    const travelling = state.phase === "travelling";
    list.replaceChildren(
      ...state.maps.map((map) => {
        const active = map.id === state.activeMapId;
        const thumb = map.background
          ? h("img", { src: map.background.path, alt: "" })
          : h("i", { class: "fa-solid fa-image", "aria-hidden": "true" });
        return h(
          "li",
          { class: `ngn-map-row${active ? " is-active" : ""}`, "data-map-id": map.id },
          h("span", { class: "ngn-map-row__thumb" }, thumb),
          h(
            "span",
            { class: "ngn-map-row__name" },
            h("strong", { text: map.name }),
            active ? h("span", { class: "ngn-badge is-known", text: t("Publiée") }) : null,
            h("span", {
              class: "ngn-muted",
              text:
                map.pois.length > 1
                  ? t("{count} lieux", { count: map.pois.length })
                  : t("{count} lieu", { count: map.pois.length })
            })
          ),
          h(
            "span",
            { class: "ngn-map-row__actions" },
            iconButton(
              "publish",
              "fa-solid fa-satellite-dish",
              active ? t("Replacer le vaisseau") : t("Publier cette carte"),
              { disabled: travelling || !map.background }
            ),
            active
              ? iconButton("unpublish", "fa-solid fa-eye-slash", t("Dépublier"), {
                  disabled: travelling
                })
              : null,
            iconButton("edit", "fa-solid fa-pen-ruler", t("Éditer")),
            iconButton("duplicate", "fa-solid fa-copy", t("Dupliquer")),
            iconButton(
              "delete",
              "fa-solid fa-trash",
              active ? t("Dépubliez avant de supprimer") : t("Supprimer"),
              { disabled: active }
            )
          )
        );
      })
    );
    if (!state.maps.length)
      list.append(
        h("li", {
          class: "ngn-muted ngn-empty",
          text: t("Aucune carte. Créez-en une pour commencer.")
        })
      );
  }

  async #saveShip(change: { name?: string; logo?: Logo }): Promise<void> {
    const ship = { ...this.ctx.state().ship, ...change };
    if (!ship.name.trim()) return this.update();
    await this.ctx.run({ action: "setShip", ship });
    this.update();
  }

  async #pickShipImage(): Promise<void> {
    const current = this.ctx.state().ship.logo;
    const path = await pickImage(current.kind === "image" ? current.path : null);
    if (path) await this.#saveShip({ logo: { kind: "image", path } });
    else this.update();
  }

  async #onClick(event: MouseEvent): Promise<void> {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-action]");
    if (!target || target.disabled) return;
    const mapId = target.closest<HTMLElement>("[data-map-id]")?.dataset.mapId;
    const state = this.ctx.state();
    const map = state.maps.find(({ id }) => id === mapId);
    switch (target.dataset.action) {
      case "create":
        return this.ctx.openEditor(null);
      case "navigator":
        return this.ctx.openNavigator();
      case "lock":
        await this.ctx.run({ action: "setLock", locked: !state.locked });
        return;
      case "shipImage":
        return this.#pickShipImage();
      case "publish":
        if (map) this.ctx.openPlacement(map.id);
        return;
      case "unpublish":
        await this.ctx.run({ action: "unpublish" });
        return;
      case "edit":
        if (map) this.ctx.openEditor(map.id);
        return;
      case "duplicate":
        if (map)
          await this.ctx.run({
            action: "duplicateMap",
            mapId: map.id,
            name: `${map.name} ${t("(copie)")}`.slice(0, 120)
          });
        return;
      case "delete":
        if (
          map &&
          confirmTwice(target, t("Confirmer la suppression de « {name} »", { name: map.name }))
        )
          await this.ctx.run({ action: "deleteMap", mapId: map.id });
        return;
    }
  }
}
