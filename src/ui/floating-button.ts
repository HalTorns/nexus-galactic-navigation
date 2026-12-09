import { MODULE_ID } from "../domain";
import { t } from "../i18n";
import { notifyError } from "./dom";
import { fabSizePx, fabVisible } from "./fab-settings";

type Position = { left: number; top: number };
type Positions = Partial<Record<string, Position>>;
const SETTING = "buttonPosition";
const DRAG_THRESHOLD = 4;

declare global {
  interface SettingConfig {
    "nexus-galactic-navigation.buttonPosition": Positions;
  }
}

export function registerButtonPosition() {
  game.settings?.register(MODULE_ID, SETTING, {
    scope: "client",
    config: false,
    type: Object,
    default: {}
  });
}

export interface ButtonState {
  /** Raison d'indisponibilité pour un joueur, ou null si la carte peut s'ouvrir. */
  blocked: string | null;
  alert: boolean;
}

type Handlers = { open: () => void; manager: () => void };
let current: { button: HTMLButtonElement; update: (state: ButtonState) => void } | null = null;
let lastState: ButtonState | null = null;
let lastHandlers: Handlers | null = null;

/** Réglages « Afficher » / « Taille » : reconstruit le bouton. */
export function refreshFloatingButton() {
  current?.button.remove();
  current = null;
  if (!lastHandlers || !fabVisible()) return;
  current = createButton(lastHandlers);
  if (lastState) current.update(lastState);
}

/** « Réinitialiser la position » : oublie la position mémorisée et replace le bouton. */
export function resetFloatingButton() {
  const userId = game.user?.id;
  if (userId && game.settings) {
    const positions = { ...game.settings.get(MODULE_ID, SETTING) };
    delete positions[userId];
    void game.settings.set(MODULE_ID, SETTING, positions).then(refreshFloatingButton, notifyError);
  } else refreshFloatingButton();
}

/** Bouton flottant déplaçable (même principe que Ship Command), position mémorisée par client. */
export function mountFloatingButton(handlers: Handlers) {
  lastHandlers = handlers;
  refreshFloatingButton();
  return (state: ButtonState) => {
    lastState = state;
    current?.update(state);
  };
}

function createButton(handlers: Handlers) {
  const userId = game.user?.id;
  const gm = game.user?.isGM === true;
  const button = document.createElement("button");
  const size = fabSizePx();
  button.style.width = `${size}px`;
  button.style.height = `${size}px`;
  button.style.fontSize = `${Math.round(size * 0.47)}px`;
  button.type = "button";
  button.className = "ngn ngn-fab";
  const icon = document.createElement("i");
  icon.className = "fa-solid fa-satellite";
  icon.setAttribute("aria-hidden", "true");
  button.append(icon);
  document.body.append(button);

  const stored = userId ? game.settings?.get(MODULE_ID, SETTING)?.[userId] : undefined;
  // Défaut : à droite de la barre de macros, après le bouton de Ship Command.
  const hotbar = document.querySelector("#hotbar")?.getBoundingClientRect();
  let position =
    stored && stored.left >= 0 && stored.top >= 0
      ? stored
      : hotbar
        ? { left: hotbar.right + 96, top: hotbar.bottom - button.offsetHeight }
        : { left: 96, top: 16 };

  const place = ({ left, top }: Position) => {
    position = {
      left: Math.max(0, Math.min(left, window.innerWidth - button.offsetWidth)),
      top: Math.max(0, Math.min(top, window.innerHeight - button.offsetHeight))
    };
    button.style.left = `${position.left}px`;
    button.style.top = `${position.top}px`;
  };
  place(position);
  const onResize = () =>
    button.isConnected ? place(position) : window.removeEventListener("resize", onResize);
  window.addEventListener("resize", onResize);

  let drag: { id: number; x: number; y: number; start: Position; moved: boolean } | null = null;
  let suppressClick = false;
  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || drag) return;
    suppressClick = false;
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      start: position,
      moved: false
    };
    button.setPointerCapture(event.pointerId);
  });
  const move = (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.moved ||= Math.hypot(dx, dy) >= DRAG_THRESHOLD;
    if (drag.moved) place({ left: drag.start.left + dx, top: drag.start.top + dy });
  };
  button.addEventListener("pointermove", move);
  button.addEventListener("pointerup", (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    move(event);
    suppressClick = drag.moved;
    drag = null;
    if (suppressClick && userId && game.settings) {
      const positions = { ...game.settings.get(MODULE_ID, SETTING), [userId]: position };
      void game.settings.set(MODULE_ID, SETTING, positions).catch(notifyError);
    }
  });
  const cancel = (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return;
    place(drag.start);
    drag = null;
  };
  button.addEventListener("pointercancel", cancel);
  button.addEventListener("lostpointercapture", cancel);
  button.addEventListener("click", (event) => {
    const fromKeyboard = event.detail === 0;
    if (fromKeyboard || !suppressClick) {
      if (button.getAttribute("aria-disabled") === "true") return;
      handlers.open();
    }
    suppressClick = false;
  });
  if (gm)
    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      handlers.manager();
    });

  const update = (state: ButtonState) => {
    const label = gm
      ? t("Navigation galactique (clic droit : cartes galactiques)")
      : state.blocked
        ? t("Navigation galactique : {reason}", { reason: state.blocked })
        : t("Navigation galactique");
    button.setAttribute("aria-label", label);
    button.dataset.tooltip = label;
    button.setAttribute("aria-disabled", String(!gm && !!state.blocked));
    button.classList.toggle("is-alert", state.alert);
  };
  return { button, update };
}
