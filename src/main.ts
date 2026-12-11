import "./styles/main.css";
import { MODULE_ID, type Command, type PrivateState } from "./domain";
import { StateStore } from "./foundry/store";
import { NavigationService } from "./services/navigation-service";
import type { NavContext } from "./ui/context";
import { notifyError } from "./ui/dom";
import { GalaxyEditor } from "./ui/editor";
import { registerFabSettings } from "./ui/fab-settings";
import {
  mountFloatingButton,
  refreshFloatingButton,
  registerButtonPosition,
  resetFloatingButton,
  type ButtonState
} from "./ui/floating-button";
import {
  applyReducedMotion,
  chatMessagesEnabled,
  registerModuleSettings
} from "./ui/module-settings";
import { GalaxyManager } from "./ui/manager";
import { GalaxyNavigator } from "./ui/navigator";
import { ShipPlacement } from "./ui/placement";
import { initLanguage, registerLanguageSetting, t, tr } from "./i18n";

const store = new StateStore();
const service = new NavigationService(store);
const isGM = () => game.user?.isGM === true;

let navigator: GalaxyNavigator | null = null;
let manager: GalaxyManager | null = null;
let placement: ShipPlacement | null = null;
const editors = new Map<string, GalaxyEditor>();
const alerted = new Set<string>();
let updateButton: ((state: ButtonState) => void) | null = null;

function playerBlocker(state: PrivateState): string | null {
  if (!state.activeMapId) return t("aucune carte publiée");
  if (state.locked) return t("navigation verrouillée");
  return null;
}

const show = (app: {
  render: (o: { force: boolean }) => Promise<unknown>;
  bringToFront: () => void;
  rendered: boolean;
}) => {
  if (app.rendered) app.bringToFront();
  else void app.render({ force: true }).catch(notifyError);
};

const ctx: NavContext = {
  store,
  service,
  state: () => store.state,
  async run(command: Command) {
    const reply = await service.execute(command);
    if (!reply.ok) ui.notifications?.warn(reply.error ? tr(reply.error) : t("Action refusée."));
    return reply.ok;
  },
  openNavigator() {
    if (!isGM()) {
      const blocked = playerBlocker(store.state);
      if (blocked)
        return void ui.notifications?.info(
          t("Navigation galactique : {reason}.", { reason: blocked })
        );
    } else if (!store.state.activeMapId) return ctx.openManager();
    navigator ??= new GalaxyNavigator(ctx);
    show(navigator);
  },
  openManager() {
    if (!isGM()) return;
    manager ??= new GalaxyManager(ctx);
    show(manager);
  },
  openEditor(mapId) {
    if (!isGM()) return;
    for (const [key, open] of editors) if (!open.rendered) editors.delete(key);
    const map = mapId ? (store.state.maps.find(({ id }) => id === mapId) ?? null) : null;
    const key = map?.id ?? `new-${foundry.utils.randomID()}`;
    let editor = editors.get(key);
    if (!editor || !editor.rendered) {
      editor = new GalaxyEditor(ctx, map);
      editors.set(map?.id ?? editor.mapId, editor);
    }
    show(editor);
  },
  openPlacement(mapId) {
    if (!isGM()) return;
    if (placement?.rendered) void placement.close();
    placement = new ShipPlacement(ctx, mapId);
    show(placement);
  }
};

function closeNavigator() {
  if (navigator?.rendered) void navigator.close();
}

async function showInterruption(travelId: string) {
  if (alerted.has(travelId)) return;
  alerted.add(travelId);
  await foundry.applications.api.DialogV2.prompt({
    window: { title: t("Voyage interrompu !"), icon: "fa-solid fa-triangle-exclamation" },
    classes: ["ngn", "ngn-alert"],
    content: `<div class="ngn-alert__body"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><p>${t("Voyage interrompu !")}</p></div>`,
    ok: { label: "OK", icon: "fa-solid fa-check" },
    rejectClose: false
  } as never);
  // OK ramène à la carte si elle est encore accessible (AC36) ; sinon retour à Foundry.
  if (isGM() || !playerBlocker(store.state)) ctx.openNavigator();
}

function refreshAll(state: PrivateState) {
  navigator?.refresh();
  manager?.refresh();
  placement?.refresh();
  for (const editor of editors.values()) editor.refresh();
  updateButton?.({
    blocked: playerBlocker(state),
    alert: isGM() && state.phase === "pending"
  });
}

function onStateChange(state: PrivateState, previous: PrivateState) {
  const gm = isGM();
  if (!gm && playerBlocker(state)) closeNavigator();
  refreshAll(state);

  const travel = state.travel;
  if (travel && travel.id !== previous.travel?.id) {
    // Départ : la carte s'ouvre chez tous, sauf chez les joueurs si la navigation est verrouillée.
    if (gm || !state.locked) ctx.openNavigator();
  }
  const ended = previous.travel;
  if (ended && state.travel?.id !== ended.id) {
    if (ended.outcome === "interrupted") void showInterruption(ended.id);
    void postTravelChat(ended.outcome, state.ship.name);
  }

  if (gm && state.pending && state.pending.id !== previous.pending?.id) {
    const who = game.users?.get(state.pending.requesterId)?.name ?? t("Un joueur");
    ui.notifications?.info(t("Navigation galactique : {who} demande un voyage.", { who }));
    ctx.openNavigator();
  }
}

Hooks.once("i18nInit", initLanguage);

Hooks.once("init", () => {
  registerLanguageSetting();
  registerFabSettings(refreshFloatingButton, resetFloatingButton);
  registerModuleSettings();
  store.register();
  registerButtonPosition();
});

type TravelEvent = "arrived" | "interrupted";
const travelChatHtml = (event: TravelEvent, ship: string) => {
  const text =
    event === "arrived"
      ? t("Le vaisseau {ship} est arrivé à destination.", { ship })
      : t("Le vaisseau {ship} : voyage interrompu !", { ship });
  const div = document.createElement("div");
  div.textContent = text;
  return `<div class="ngn-chat ngn-chat--${event}"><i class="fa-solid ${
    event === "arrived" ? "fa-satellite" : "fa-triangle-exclamation"
  }" aria-hidden="true"></i> ${div.innerHTML}</div>`;
};

/** G2 : message de chat (MJ actif seulement), réécrit dans la langue de chaque lecteur. */
async function postTravelChat(event: TravelEvent, ship: string) {
  if (!chatMessagesEnabled() || game.users?.activeGM?.id !== game.user?.id) return;
  await ChatMessage.create({
    content: travelChatHtml(event, ship),
    speaker: { alias: "Nexus Galactic Navigation" },
    flags: { [MODULE_ID]: { event, ship } }
  } as never).catch(notifyError);
}

Hooks.on("renderChatMessageHTML", (message: ChatMessage.Implementation, html: HTMLElement) => {
  const flag = (message.flags as Record<string, { event?: TravelEvent; ship?: string }>)[MODULE_ID];
  const box = html.querySelector(".ngn-chat");
  if (!message.author?.isGM) return; // un joueur pourrait poser ces drapeaux
  if (box && (flag?.event === "arrived" || flag?.event === "interrupted"))
    box.outerHTML = travelChatHtml(flag.event, flag.ship ?? "");
});

Hooks.once("ready", () => {
  applyReducedMotion();
  store.reload();
  store.subscribe(onStateChange);
  service.start();
  updateButton = mountFloatingButton({
    open: () => ctx.openNavigator(),
    manager: () => ctx.openManager()
  });
  refreshAll(store.state);
  // Arrivée pendant un trajet : rejoindre l'animation au bon avancement.
  if (store.state.travel && (isGM() || !playerBlocker(store.state))) ctx.openNavigator();
  Hooks.on("userConnected", () => refreshAll(store.state));
  const mod = game.modules?.get(MODULE_ID) as { api?: unknown } | undefined;
  if (mod) mod.api = { open: () => ctx.openNavigator(), manager: () => ctx.openManager() };
});
