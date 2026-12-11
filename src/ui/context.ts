import type { Command, PrivateState } from "../domain";
import type { StateStore } from "../foundry/store";
import type { NavigationService } from "../services/navigation-service";
import { t } from "../i18n";

/** Accès partagé des fenêtres à l'état et aux commandes. */
export interface NavContext {
  store: StateStore;
  service: NavigationService;
  /** Exécute une commande et notifie l'erreur éventuelle ; renvoie true si appliquée. */
  run(command: Command): Promise<boolean>;
  openNavigator(): void;
  openManager(): void;
  openEditor(mapId: string | null): void;
  openPlacement(mapId: string): void;
  state(): PrivateState;
}

export const userName = (id: string) => game.users?.get(id)?.name ?? t("Joueur inconnu");
export const isGM = () => game.user?.isGM === true;
