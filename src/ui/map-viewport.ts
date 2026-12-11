import { clampPoint, type Logo, type MapBackground, type Point } from "../domain";
import { h, logoElement, shipIconOffset } from "./dom";
import { t } from "../i18n";

/** Zoom minimal = ajustement « contain » : toute l'image visible, jamais plus petite. */
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 5;
const DRAG_THRESHOLD = 4;
const KEY_PAN = 60;

export interface MarkerSpec {
  id: string;
  point: Point;
  /** Taille écran en px, constante quel que soit le zoom. */
  size: number;
  logo: Logo | null;
  label: string;
  kind: "poi" | "ship" | "target" | "start";
  rotation?: number;
  className?: string;
  draggable?: boolean;
  selected?: boolean;
}

export interface Line {
  from: Point;
  to: Point;
  className: string;
}

export interface ViewportHandlers {
  onSelect?: (id: string) => void;
  onPick?: (point: Point) => void;
  onDragEnd?: (id: string, point: Point) => void;
  onCenterRequest?: () => void;
}

interface Marker {
  el: HTMLButtonElement;
  spec: MarkerSpec;
  key: string;
  /** Angle appliqué (non normalisé) : la transition CSS tourne par le plus court chemin. */
  angle?: number;
}

type Gesture =
  | { kind: "pan"; id: number; x: number; y: number; tx: number; ty: number; moved: boolean }
  | {
      kind: "marker";
      id: number;
      x: number;
      y: number;
      markerId: string;
      moved: boolean;
      drag: boolean;
    };

/**
 * Vue de carte en DOM : image transformée (zoom/pan) et couche de marqueurs à taille écran
 * constante. Les coordonnées persistantes sont normalisées [0,1] sur l'image naturelle.
 */
export class MapViewport {
  readonly root: HTMLDivElement;
  readonly #stage: HTMLDivElement;
  readonly #img: HTMLImageElement;
  readonly #svg: SVGSVGElement;
  readonly #layer: HTMLDivElement;
  readonly #empty: HTMLParagraphElement;
  readonly #markers = new Map<string, Marker>();
  readonly #resize: ResizeObserver;
  #lines: Line[] = [];
  #bg: MapBackground | null = null;
  #fit = 1;
  #zoom = 1;
  #tx = 0;
  #ty = 0;
  #vw = 0;
  #vh = 0;
  #gesture: Gesture | null = null;
  #fitted = false;

  constructor(readonly handlers: ViewportHandlers = {}) {
    this.#img = h("img", { class: "ngn-stage__image", alt: "", draggable: "false" });
    this.#stage = h("div", { class: "ngn-stage" }, this.#img);
    this.#svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.#svg.classList.add("ngn-lines");
    this.#svg.setAttribute("aria-hidden", "true");
    this.#layer = h("div", { class: "ngn-markers" });
    this.#empty = h("p", { class: "ngn-viewport__empty", text: t("Aucune image de fond") });
    this.root = h(
      "div",
      {
        class: "ngn-viewport",
        tabindex: 0,
        role: "application",
        "aria-label": t("Carte : glisser pour déplacer, molette ou +/− pour zoomer, C pour centrer")
      },
      this.#stage,
      this.#svg,
      this.#layer,
      this.#empty
    );
    this.root.addEventListener("pointerdown", this.#down);
    this.root.addEventListener("pointermove", this.#move);
    this.root.addEventListener("pointerup", this.#up);
    this.root.addEventListener("pointercancel", this.#cancel);
    this.root.addEventListener("wheel", this.#wheel, { passive: false });
    this.root.addEventListener("keydown", this.#key);
    this.root.addEventListener("click", this.#keyboardClick);
    this.#resize = new ResizeObserver(() => this.#onResize());
    this.#resize.observe(this.root);
  }

  destroy(): void {
    this.#resize.disconnect();
    this.root.remove();
  }

  get scale() {
    return this.#fit * this.#zoom;
  }

  get zoom() {
    return this.#zoom;
  }

  setBackground(bg: MapBackground | null): void {
    const changed =
      bg?.path !== this.#bg?.path ||
      bg?.width !== this.#bg?.width ||
      bg?.height !== this.#bg?.height;
    this.#bg = bg;
    this.root.classList.toggle("is-empty", !bg);
    if (!changed) return;
    if (bg) {
      this.#img.src = bg.path;
      this.#img.style.width = `${bg.width}px`;
      this.#img.style.height = `${bg.height}px`;
    } else this.#img.removeAttribute("src");
    this.#fitted = false;
    this.fit();
  }

  setMarkers(specs: MarkerSpec[]): void {
    const keep = new Set<string>();
    specs.forEach((spec, index) => {
      keep.add(spec.id);
      const key = JSON.stringify([spec.logo, spec.label, spec.kind, spec.className, spec.size]);
      let marker = this.#markers.get(spec.id);
      if (!marker || marker.key !== key) {
        marker?.el.remove();
        marker = { el: this.#createMarker(spec), spec, key };
        this.#markers.set(spec.id, marker);
      }
      // Pendant un glisser local, la position affichée reste celle du pointeur.
      const dragging =
        this.#gesture?.kind === "marker" &&
        this.#gesture.drag &&
        this.#gesture.markerId === spec.id &&
        this.#gesture.moved;
      marker.spec = dragging ? { ...spec, point: marker.spec.point } : spec;
      marker.el.classList.toggle("is-selected", !!spec.selected);
      marker.el.classList.toggle("is-draggable", !!spec.draggable);
      marker.el.style.zIndex = String(
        spec.kind === "ship" ? 1000 : spec.kind === "target" ? 900 : index + 1
      );
      this.#rotate(marker);
    });
    for (const [id, marker] of this.#markers)
      if (!keep.has(id)) {
        marker.el.remove();
        this.#markers.delete(id);
      }
    this.#layout();
  }

  /** Mise à jour légère d'une position (animation) sans recréer le marqueur. */
  moveMarker(id: string, point: Point, rotation?: number): void {
    const marker = this.#markers.get(id);
    if (!marker) return;
    marker.spec = { ...marker.spec, point, rotation: rotation ?? marker.spec.rotation };
    this.#rotate(marker);
    this.#place(marker);
  }

  /** Classe d'état sur un marqueur (animation du vaisseau) sans le recréer. */
  toggleMarkerClass(id: string, className: string, on: boolean): void {
    this.#markers.get(id)?.el.classList.toggle(className, on);
  }

  setLines(lines: Line[]): void {
    this.#lines = lines;
    this.#drawLines();
  }

  #createMarker(spec: MarkerSpec): HTMLButtonElement {
    const glyph = spec.logo
      ? logoElement(spec.logo, spec.kind === "ship")
      : h("span", { class: "ngn-marker__dot" });
    const el = h(
      "button",
      {
        type: "button",
        class: `ngn-marker ngn-marker--${spec.kind} ${spec.className ?? ""}`,
        "data-marker-id": spec.id,
        "aria-label": spec.label
      },
      spec.kind === "ship" ? h("span", { class: "ngn-marker__trail" }) : null,
      h("span", { class: "ngn-marker__glyph" }, glyph),
      h("span", { class: "ngn-marker__label", text: spec.label })
    );
    el.style.setProperty("--ngn-marker-size", `${spec.size}px`);
    this.#layer.append(el);
    return el;
  }

  #rotate(marker: Marker): void {
    if (marker.spec.kind !== "ship") return;
    const glyph = marker.el.querySelector<HTMLElement>(".ngn-marker__glyph");
    const offset = marker.spec.logo ? shipIconOffset(marker.spec.logo) : 0;
    const heading = marker.spec.rotation ?? 0;
    const target = heading + offset;
    const previous = marker.angle ?? target;
    const angle = previous + ((((target - previous) % 360) + 540) % 360) - 180;
    marker.angle = angle;
    marker.el.style.setProperty("--ngn-heading", `${heading}deg`);
    if (glyph) glyph.style.transform = `rotate(${angle}deg)`;
  }

  // ---- caméra ---------------------------------------------------------------------------

  fit(): void {
    const bg = this.#bg;
    this.#measure();
    if (!bg || !this.#vw || !this.#vh) return;
    this.#fit = Math.min(this.#vw / bg.width, this.#vh / bg.height);
    this.#zoom = 1;
    this.#tx = (this.#vw - bg.width * this.scale) / 2;
    this.#ty = (this.#vh - bg.height * this.scale) / 2;
    this.#fitted = true;
    this.#layout();
  }

  zoomBy(factor: number, cx = this.#vw / 2, cy = this.#vh / 2): void {
    const bg = this.#bg;
    if (!bg) return;
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, this.#zoom * factor));
    const ix = (cx - this.#tx) / this.scale;
    const iy = (cy - this.#ty) / this.scale;
    this.#zoom = next;
    this.#tx = cx - ix * this.scale;
    this.#ty = cy - iy * this.scale;
    this.#layout();
  }

  centerOn(point: Point): void {
    const bg = this.#bg;
    if (!bg) return;
    this.#tx = this.#vw / 2 - point.x * bg.width * this.scale;
    this.#ty = this.#vh / 2 - point.y * bg.height * this.scale;
    this.#layout();
  }

  toScreen(point: Point): { x: number; y: number } {
    const bg = this.#bg ?? { width: 0, height: 0 };
    return {
      x: this.#tx + point.x * bg.width * this.scale,
      y: this.#ty + point.y * bg.height * this.scale
    };
  }

  /** Point normalisé sous le pointeur, ou null hors image. */
  toImage(clientX: number, clientY: number, clamp = false): Point | null {
    const bg = this.#bg;
    if (!bg) return null;
    const rect = this.root.getBoundingClientRect();
    const point = {
      x: (clientX - rect.left - this.#tx) / (bg.width * this.scale),
      y: (clientY - rect.top - this.#ty) / (bg.height * this.scale)
    };
    if (clamp) return clampPoint(point);
    return point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1 ? point : null;
  }

  #measure(): void {
    this.#vw = this.root.clientWidth;
    this.#vh = this.root.clientHeight;
  }

  #onResize(): void {
    const oldW = this.#vw;
    const oldH = this.#vh;
    this.#measure();
    const bg = this.#bg;
    if (!bg || !this.#vw || !this.#vh) return;
    if (!this.#fitted || !oldW || !oldH) return this.fit();
    // Conserver l'échelle absolue et l'ancrage haut-gauche : la carte ne glisse pas sous le pointeur.
    const scale = this.scale;
    this.#fit = Math.min(this.#vw / bg.width, this.#vh / bg.height);
    this.#zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, scale / this.#fit));
    this.#layout();
  }

  #clampPan(): void {
    const bg = this.#bg;
    if (!bg) return;
    // Carte fixée au cadre : plus petite que la vue sur un axe, elle y reste centrée ; sinon ses
    // bords ne rentrent jamais dans le cadre (pas de vide au glisser).
    const axis = (t: number, size: number, view: number) =>
      size <= view ? (view - size) / 2 : Math.min(0, Math.max(view - size, t));
    this.#tx = axis(this.#tx, bg.width * this.scale, this.#vw);
    this.#ty = axis(this.#ty, bg.height * this.scale, this.#vh);
  }

  #layout(): void {
    this.#clampPan();
    this.#stage.style.transform = `translate(${this.#tx}px, ${this.#ty}px) scale(${this.scale})`;
    for (const marker of this.#markers.values()) this.#place(marker);
    this.#drawLines();
  }

  #place(marker: Marker): void {
    const { x, y } = this.toScreen(marker.spec.point);
    marker.el.style.transform = `translate(${x}px, ${y}px)`;
  }

  #drawLines(): void {
    // Éléments réutilisés : redessinés à chaque image pendant un voyage sans relancer leurs animations CSS.
    const existing = [...this.#svg.children];
    existing.slice(this.#lines.length).forEach((el) => el.remove());
    this.#lines.forEach((line, index) => {
      let el = existing[index];
      if (!el) {
        el = document.createElementNS("http://www.w3.org/2000/svg", "line");
        this.#svg.append(el);
      }
      const a = this.toScreen(line.from);
      const b = this.toScreen(line.to);
      el.setAttribute("x1", String(a.x));
      el.setAttribute("y1", String(a.y));
      el.setAttribute("x2", String(b.x));
      el.setAttribute("y2", String(b.y));
      if (el.getAttribute("class") !== line.className) el.setAttribute("class", line.className);
    });
  }

  // ---- interactions ---------------------------------------------------------------------

  readonly #down = (event: PointerEvent): void => {
    if (event.button !== 0 || this.#gesture) return;
    const markerEl = (event.target as HTMLElement).closest<HTMLElement>("[data-marker-id]");
    const markerId = markerEl?.dataset.markerId;
    const marker = markerId ? this.#markers.get(markerId) : undefined;
    this.#gesture = marker
      ? {
          kind: "marker",
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          markerId: marker.spec.id,
          moved: false,
          drag: !!marker.spec.draggable
        }
      : {
          kind: "pan",
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          tx: this.#tx,
          ty: this.#ty,
          moved: false
        };
    this.root.setPointerCapture(event.pointerId);
    this.root.focus({ preventScroll: true });
    event.preventDefault();
  };

  readonly #move = (event: PointerEvent): void => {
    const g = this.#gesture;
    if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    g.moved ||= Math.hypot(dx, dy) >= DRAG_THRESHOLD;
    if (!g.moved) return;
    if (g.kind === "pan") {
      this.#tx = g.tx + dx;
      this.#ty = g.ty + dy;
      this.root.classList.add("is-panning");
      this.#layout();
    } else if (g.drag) {
      const point = this.toImage(event.clientX, event.clientY, true);
      if (point) this.moveMarker(g.markerId, point);
    }
  };

  readonly #up = (event: PointerEvent): void => {
    const g = this.#gesture;
    if (!g || g.id !== event.pointerId) return;
    this.#gesture = null;
    this.root.classList.remove("is-panning");
    if (g.kind === "pan") {
      if (!g.moved) {
        const point = this.toImage(event.clientX, event.clientY);
        if (point) this.handlers.onPick?.(point);
      }
      return;
    }
    if (!g.moved) this.handlers.onSelect?.(g.markerId);
    else if (g.drag) {
      const marker = this.#markers.get(g.markerId);
      if (marker) this.handlers.onDragEnd?.(g.markerId, marker.spec.point);
    }
  };

  readonly #cancel = (event: PointerEvent): void => {
    if (this.#gesture?.id === event.pointerId) this.#gesture = null;
    this.root.classList.remove("is-panning");
  };

  /** Activation clavier d'un marqueur (Entrée / Espace). */
  readonly #keyboardClick = (event: MouseEvent): void => {
    if (event.detail !== 0) return;
    const id = (event.target as HTMLElement).closest<HTMLElement>("[data-marker-id]")?.dataset
      .markerId;
    if (id) this.handlers.onSelect?.(id);
  };

  readonly #wheel = (event: WheelEvent): void => {
    event.preventDefault();
    const rect = this.root.getBoundingClientRect();
    this.zoomBy(
      Math.exp(-event.deltaY * 0.0015),
      event.clientX - rect.left,
      event.clientY - rect.top
    );
  };

  readonly #key = (event: KeyboardEvent): void => {
    if ((event.target as HTMLElement).matches("input, textarea, select")) return;
    const actions: Record<string, () => void> = {
      "+": () => this.zoomBy(1.25),
      "=": () => this.zoomBy(1.25),
      "-": () => this.zoomBy(0.8),
      "0": () => this.fit(),
      c: () => this.handlers.onCenterRequest?.(),
      C: () => this.handlers.onCenterRequest?.(),
      ArrowLeft: () => this.#panBy(KEY_PAN, 0),
      ArrowRight: () => this.#panBy(-KEY_PAN, 0),
      ArrowUp: () => this.#panBy(0, KEY_PAN),
      ArrowDown: () => this.#panBy(0, -KEY_PAN)
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    action();
  };

  #panBy(dx: number, dy: number): void {
    this.#tx += dx;
    this.#ty += dy;
    this.#layout();
  }
}
