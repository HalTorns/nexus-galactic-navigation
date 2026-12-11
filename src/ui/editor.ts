import {
  DEFAULT_POI_ICON,
  LIMITS,
  POI_ICONS,
  publicPoi,
  UNKNOWN_PLACE,
  type Discovery,
  type GalacticMap,
  type Point,
  type PointOfInterest
} from "../domain";
import { button, confirmTwice, h, iconButton, notifyError } from "./dom";
import { DomApplication } from "./dom-application";
import type { NavContext } from "./context";
import { MapViewport, type MarkerSpec } from "./map-viewport";
import { measureImage, pickImage } from "./pickers";
import { t } from "../i18n";

type Tool = "select" | "add" | "start";
const START_ID = "__start";
const TOOLS: { tool: Tool; icon: string; label: string }[] = [
  { tool: "select", icon: "fa-solid fa-arrow-pointer", label: "Sélectionner / déplacer" },
  {
    tool: "add",
    icon: "fa-solid fa-location-dot",
    label: "Ajouter un lieu (cliquer sur la carte)"
  },
  { tool: "start", icon: "fa-solid fa-flag-checkered", label: "Placer le point de départ" }
];
const DISCOVERIES: { value: Discovery; label: string }[] = [
  { value: "hidden", label: "Masqué" },
  { value: "detected", label: "Détecté" },
  { value: "known", label: "Connu" }
];

/** Galaxy Editor (MJ) : brouillon local, sauvegarde explicite. */
export class GalaxyEditor extends DomApplication {
  #draft: GalacticMap;
  #baseRevision: number | null;
  #dirty = false;
  #tool: Tool = "select";
  #selected: string | null = null;
  #playerView = false;
  #viewport: MapViewport | null = null;
  #closing = false;
  #els!: {
    name: HTMLInputElement;
    side: HTMLElement;
    form: HTMLElement;
    save: HTMLButtonElement;
    toolbar: HTMLElement;
    preview: HTMLButtonElement;
  };

  constructor(
    readonly ctx: NavContext,
    map: GalacticMap | null
  ) {
    super({
      // Chaque nouveau brouillon a sa fenêtre : un même id ferait remplacer le DOM du précédent.
      id: `ngn-editor-${map?.id ?? `new-${foundry.utils.randomID()}`}`,
      position: {
        width: Math.round(window.innerWidth * 0.9),
        height: Math.round(window.innerHeight * 0.9),
        left: Math.round(window.innerWidth * 0.05),
        top: Math.round(window.innerHeight * 0.05)
      }
    });
    this.#baseRevision = map?.revision ?? null;
    this.#draft = map
      ? structuredClone(map)
      : {
          id: foundry.utils.randomID(),
          name: t("Nouvelle carte"),
          background: null,
          defaultPosition: null,
          pois: [],
          revision: 0
        };
    this.#dirty = !map;
  }

  get mapId() {
    return this.#draft.id;
  }

  override get title() {
    return t("Éditeur de carte galactique");
  }

  static override DEFAULT_OPTIONS = {
    classes: ["ngn", "ngn-editor"],
    window: { title: "Éditeur de carte galactique", icon: "fa-solid fa-pen-ruler", resizable: true }
  };

  protected override build(content: HTMLElement): void {
    const viewport = new MapViewport({
      onPick: (point) => this.#onPick(point),
      onSelect: (id) => this.#selectPoi(id === START_ID ? null : id),
      onDragEnd: (id, point) => this.#onDrag(id, point),
      onCenterRequest: () => viewport.fit()
    });
    this.#viewport = viewport;
    const name = h("input", {
      type: "text",
      name: "mapName",
      maxlength: LIMITS.nameMax,
      "aria-label": t("Nom de la carte")
    });
    const preview = iconButton("preview", "fa-solid fa-user", t("Aperçu joueur"), {
      "aria-pressed": "false"
    });
    const toolbar = h(
      "header",
      { class: "ngn-toolbar" },
      h(
        "div",
        { class: "ngn-toolbar__group", role: "toolbar", "aria-label": t("Outils") },
        ...TOOLS.map((tl) => iconButton("tool", tl.icon, t(tl.label), { "data-tool": tl.tool }))
      ),
      h(
        "div",
        { class: "ngn-toolbar__group" },
        iconButton("zoomOut", "fa-solid fa-minus", t("Dézoomer")),
        iconButton("zoomIn", "fa-solid fa-plus", t("Zoomer")),
        iconButton("fit", "fa-solid fa-expand", t("Ajuster")),
        preview
      )
    );
    const form = h("div", { class: "ngn-poi-form" });
    const side = h(
      "aside",
      { class: "ngn-side" },
      h(
        "section",
        { class: "ngn-card ngn-map-fields" },
        h("label", { class: "ngn-field" }, t("Nom de la carte"), name),
        button("background", t("Choisir l'image de fond…"), "fa-solid fa-image")
      ),
      form
    );
    const save = button("save", t("Enregistrer"), "fa-solid fa-floppy-disk", {
      class: "ngn-primary"
    });
    const footer = h(
      "footer",
      { class: "ngn-status" },
      h("span", { class: "ngn-muted ngn-editor__hint" }),
      button("revert", t("Annuler les modifications"), "fa-solid fa-rotate-left"),
      save
    );
    content.append(
      h(
        "div",
        { class: "ngn-nav" },
        toolbar,
        h("div", { class: "ngn-nav__main" }, viewport.root, side),
        footer
      )
    );
    this.#els = { name, side, form, save, toolbar, preview };
    name.addEventListener("input", () => {
      this.#draft.name = name.value;
      this.#touch(false);
    });
    content.addEventListener("click", (event) => void this.#onClick(event).catch(notifyError));
    form.addEventListener("input", (event) => this.#onFormInput(event));
    form.addEventListener("change", (event) => this.#onFormInput(event));
  }

  protected override teardown(): void {
    this.#viewport?.destroy();
    this.#viewport = null;
  }

  #touch(rerenderForm = true): void {
    this.#dirty = true;
    this.update(rerenderForm);
  }

  protected override update(rerenderForm = true): void {
    const viewport = this.#viewport;
    if (!viewport) return;
    const draft = this.#draft;
    const { name, save, toolbar, preview } = this.#els;
    if (document.activeElement !== name) name.value = draft.name;
    save.disabled = !this.#dirty;
    if (this.window.title)
      this.window.title.textContent = `${t("Éditeur : {name}", { name: draft.name || t("sans nom") })}${this.#dirty ? " •" : ""}`;
    preview.setAttribute("aria-pressed", String(this.#playerView));
    toolbar
      .querySelectorAll<HTMLElement>("[data-tool]")
      .forEach((el) => el.setAttribute("aria-pressed", String(el.dataset.tool === this.#tool)));
    const hint = this.element.querySelector(".ngn-editor__hint");
    if (hint)
      hint.textContent = !draft.background
        ? t("Choisissez d'abord une image de fond.")
        : this.#tool === "add"
          ? t("Cliquez sur la carte pour ajouter un lieu.")
          : this.#tool === "start"
            ? t("Cliquez sur la carte pour placer le point de départ proposé.")
            : t("Glissez les lieux pour les déplacer. Glisser le fond déplace la vue.");
    viewport.setBackground(draft.background);
    const markers: MarkerSpec[] = draft.pois.flatMap((poi): MarkerSpec[] => {
      if (this.#playerView) {
        const pub = publicPoi(poi);
        if (!pub) return [];
        return [
          {
            id: poi.id,
            point: poi.position,
            size: poi.markerSize,
            logo: poi.logo,
            label: pub.discovery === "known" ? pub.name : t(UNKNOWN_PLACE),
            kind: "poi",
            className: `is-${poi.discovery}`
          }
        ];
      }
      return [
        {
          id: poi.id,
          point: poi.position,
          size: poi.markerSize,
          logo: poi.logo,
          label: poi.name,
          kind: "poi",
          className: `is-${poi.discovery}`,
          draggable: true,
          selected: poi.id === this.#selected
        }
      ];
    });
    if (draft.defaultPosition && !this.#playerView)
      markers.push({
        id: START_ID,
        point: draft.defaultPosition,
        size: 28,
        logo: null,
        label: t("Point de départ proposé"),
        kind: "start",
        draggable: true
      });
    viewport.setMarkers(markers);
    if (rerenderForm) this.#renderForm();
  }

  #poi(): PointOfInterest | undefined {
    return this.#draft.pois.find(({ id }) => id === this.#selected);
  }

  #renderForm(): void {
    const poi = this.#poi();
    const form = this.#els.form;
    if (!poi) {
      form.replaceChildren(
        h("p", {
          class: "ngn-muted",
          text: t("{count} lieu(x). Sélectionnez un lieu pour le modifier.", {
            count: this.#draft.pois.length
          })
        })
      );
      return;
    }
    const builtin = poi.logo.kind === "builtin" ? poi.logo.key : "__image";
    const logo = h(
      "select",
      { name: "logo" },
      ...POI_ICONS.map((i) =>
        h("option", { value: i.key, text: t(i.label), selected: i.key === builtin })
      ),
      h("option", {
        value: "__image",
        text: poi.logo.kind === "image" ? t("Image personnalisée") : "Image…",
        selected: builtin === "__image"
      })
    );
    const discovery = h(
      "select",
      { name: "discovery" },
      ...DISCOVERIES.map((d) =>
        h("option", { value: d.value, text: t(d.label), selected: d.value === poi.discovery })
      )
    );
    form.replaceChildren(
      h(
        "section",
        { class: "ngn-card ngn-poi" },
        h("h3", { text: t("Lieu") }),
        h(
          "label",
          { class: "ngn-field" },
          t("Nom"),
          h("input", { type: "text", name: "name", value: poi.name, maxlength: LIMITS.nameMax })
        ),
        h(
          "div",
          { class: "ngn-row" },
          h("label", { class: "ngn-field" }, t("Logo"), logo),
          iconButton("poiLogoImage", "fa-solid fa-image", t("Choisir une image de logo"))
        ),
        h(
          "label",
          { class: "ngn-field" },
          t("Taille ({min}–{max} px)", { min: LIMITS.markerMin, max: LIMITS.markerMax }),
          h("input", {
            type: "range",
            name: "markerSize",
            min: LIMITS.markerMin,
            max: LIMITS.markerMax,
            step: 2,
            value: poi.markerSize
          })
        ),
        h("label", { class: "ngn-field" }, t("État de découverte"), discovery),
        h(
          "label",
          { class: "ngn-field" },
          t("Description"),
          h("textarea", {
            name: "description",
            rows: 5,
            maxlength: LIMITS.descriptionMax,
            text: poi.description
          })
        ),
        h(
          "div",
          { class: "ngn-row" },
          poi.illustration
            ? h("img", { class: "ngn-thumb", src: poi.illustration, alt: "" })
            : h("span", { class: "ngn-muted", text: t("Pas d'illustration") }),
          iconButton("illustration", "fa-solid fa-image", t("Choisir l'illustration")),
          poi.illustration
            ? iconButton("clearIllustration", "fa-solid fa-xmark", t("Retirer l'illustration"))
            : null
        ),
        h("p", {
          class: "ngn-muted",
          text: t("Position : {x} %, {y} %", {
            x: (poi.position.x * 100).toFixed(1),
            y: (poi.position.y * 100).toFixed(1)
          })
        }),
        iconButton("deletePoi", "fa-solid fa-trash", t("Supprimer ce lieu"), {
          class: "ngn-icon-button ngn-danger-outline"
        })
      )
    );
  }

  #onFormInput(event: Event): void {
    const poi = this.#poi();
    const target = event.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
    if (!poi || !target.name) return;
    switch (target.name) {
      case "name":
        poi.name = target.value;
        break;
      case "markerSize":
        poi.markerSize = Math.min(
          LIMITS.markerMax,
          Math.max(LIMITS.markerMin, Math.round(Number(target.value)))
        );
        break;
      case "description":
        poi.description = target.value.slice(0, LIMITS.descriptionMax);
        break;
      case "discovery":
        poi.discovery = target.value as Discovery;
        break;
      case "logo":
        if (event.type !== "change") return;
        if (target.value === "__image") {
          void this.#pickPoiLogo();
          return;
        }
        poi.logo = { kind: "builtin", key: target.value };
        break;
      default:
        return;
    }
    // Pas de reconstruction du formulaire pendant la saisie (garde le focus).
    this.#touch(event.type === "change" && target.tagName === "SELECT");
  }

  async #pickPoiLogo(): Promise<void> {
    const poi = this.#poi();
    if (!poi) return;
    const path = await pickImage(poi.logo.kind === "image" ? poi.logo.path : null);
    if (path) poi.logo = { kind: "image", path };
    this.#touch();
  }

  #onPick(point: Point): void {
    if (this.#playerView) return;
    if (this.#tool === "add") {
      const poi: PointOfInterest = {
        id: foundry.utils.randomID(),
        name: t("Nouveau lieu"),
        logo: { kind: "builtin", key: DEFAULT_POI_ICON },
        markerSize: LIMITS.markerDefault,
        position: point,
        description: "",
        illustration: null,
        discovery: "hidden"
      };
      this.#draft.pois.push(poi);
      this.#selected = poi.id;
      this.#tool = "select";
      this.#touch();
      this.#els.form.querySelector<HTMLInputElement>("input[name='name']")?.select();
      return;
    }
    if (this.#tool === "start") {
      this.#draft.defaultPosition = point;
      this.#tool = "select";
      this.#touch();
      return;
    }
    this.#selectPoi(null);
  }

  #selectPoi(id: string | null): void {
    if (this.#playerView) return;
    this.#selected = id;
    this.update();
  }

  #onDrag(id: string, point: Point): void {
    if (id === START_ID) this.#draft.defaultPosition = point;
    else {
      const poi = this.#draft.pois.find((p) => p.id === id);
      if (!poi) return;
      poi.position = point;
      this.#selected = id;
    }
    this.#touch();
  }

  async #onClick(event: MouseEvent): Promise<void> {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-action]");
    if (!target || target.disabled) return;
    const poi = this.#poi();
    switch (target.dataset.action) {
      case "tool":
        this.#tool = (target.dataset.tool as Tool) ?? "select";
        this.#playerView = false;
        return this.update(false);
      case "zoomIn":
        return this.#viewport?.zoomBy(1.25);
      case "zoomOut":
        return this.#viewport?.zoomBy(0.8);
      case "fit":
        return this.#viewport?.fit();
      case "preview":
        this.#playerView = !this.#playerView;
        this.#selected = null;
        return this.update();
      case "background": {
        const path = await pickImage(this.#draft.background?.path);
        if (!path) return;
        const size = await measureImage(path);
        this.#draft.background = { path, ...size };
        return this.#touch();
      }
      case "poiLogoImage":
        return this.#pickPoiLogo();
      case "illustration": {
        if (!poi) return;
        const path = await pickImage(poi.illustration);
        if (path) poi.illustration = path;
        return this.#touch();
      }
      case "clearIllustration":
        if (poi) poi.illustration = null;
        return this.#touch();
      case "deletePoi":
        if (
          poi &&
          confirmTwice(target, t("Confirmer la suppression de « {name} »", { name: poi.name }))
        ) {
          this.#draft.pois = this.#draft.pois.filter((p) => p.id !== poi.id);
          this.#selected = null;
          this.#touch();
        }
        return;
      case "revert":
        return this.#revert();
      case "save":
        await this.#save();
        return;
    }
  }

  #revert(): void {
    const stored = this.ctx.state().maps.find(({ id }) => id === this.#draft.id);
    if (!stored) return void this.close({ force: true } as never);
    this.#draft = structuredClone(stored);
    this.#baseRevision = stored.revision;
    this.#dirty = false;
    this.#selected = null;
    this.update();
  }

  async #save(): Promise<boolean> {
    const draft = this.#draft;
    draft.name = draft.name.trim();
    const ok = await this.ctx.run({
      action: "saveMap",
      map: draft,
      baseRevision: this.#baseRevision
    });
    if (!ok) return false;
    const stored = this.ctx.state().maps.find(({ id }) => id === draft.id);
    this.#baseRevision = stored?.revision ?? this.#baseRevision;
    this.#dirty = false;
    ui.notifications?.info(t("Carte « {name} » enregistrée.", { name: draft.name }));
    this.update(false);
    return true;
  }

  override async close(options?: Parameters<foundry.applications.api.ApplicationV2["close"]>[0]) {
    if (this.#dirty && !this.#closing && !(options as { force?: boolean } | undefined)?.force) {
      this.#closing = true;
      const discard = await foundry.applications.api.DialogV2.confirm({
        window: { title: t("Modifications non enregistrées") },
        content: t("<p>Fermer l'éditeur et abandonner les modifications ?</p>"),
        yes: { label: t("Abandonner") },
        no: { label: t("Continuer l'édition") },
        rejectClose: false
      });
      this.#closing = false;
      if (!discard) return this;
    }
    return super.close(options);
  }
}
