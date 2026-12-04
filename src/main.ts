import "./styles/main.css";
import { MODULE_ID, type Command, type PrivateState } from "./domain";
import { StateStore } from "./foundry/store";
import { NavigationService } from "./services/navigation-service";
import type { NavContext } from "./ui/context";
import { notifyError } from "./ui/dom";
import { GalaxyEditor } from "./ui/editor";
import {
  mountFloatingButton,
  registerButtonPosition,
  type ButtonState
} from "./ui/floating-button";
import { GalaxyManager } from "./ui/manager";
import { GalaxyNavigator } from "./ui/navigator";
import { ShipPlacement } from "./ui/placement";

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
  if (!state.activeMapId) return "aucune carte publiée";
  if (state.locked) return "navigation verrouillée";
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
    if (!reply.ok) ui.notifications?.warn(reply.error ?? "Action refusée.");
    return reply.ok;
  },
  openNavigator() {
    if (!isGM()) {
      const blocked = playerBlocker(store.state);
      if (blocked) return void ui.notifications?.info(`Navigation galactique : ${blocked}.`);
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
    window: { title: "Voyage interrompu !", icon: "fa-solid fa-triangle-exclamation" },
    classes: ["ngn", "ngn-alert"],
    content:
      '<div class="ngn-alert__body"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><p>Voyage interrompu !</p></div>',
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
  if (ended && state.travel?.id !== ended.id && ended.outcome === "interrupted")
    void showInterruption(ended.id);

  if (gm && state.pending && state.pending.id !== previous.pending?.id) {
    const who = game.users?.get(state.pending.requesterId)?.name ?? "Un joueur";
    ui.notifications?.info(`Navigation galactique : ${who} demande un voyage.`);
    ctx.openNavigator();
  }
}

Hooks.once("init", () => {
  store.register();
  registerButtonPosition();
});

Hooks.once("ready", () => {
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
