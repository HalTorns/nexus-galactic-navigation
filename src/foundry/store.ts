import { emptyState, MODULE_ID, parseState, type PrivateState } from "../domain";
import { N_, t } from "../i18n";

const SETTING = "state";

declare global {
  interface SettingConfig {
    "nexus-galactic-navigation.state": Partial<Record<string, unknown>>;
  }
}

type Listener = (state: PrivateState, previous: PrivateState) => void;

/**
 * État canonique dans un réglage de monde (écriture MJ uniquement, contrôlée par le serveur).
 * Comme tout stockage Foundry, il est lisible en console par un joueur (limite acceptée) ;
 * l'interface joueur n'affiche que la projection publique.
 */
export class StateStore {
  #state: PrivateState = emptyState();
  #error: string | null = null;
  #loaded = false;
  readonly #listeners = new Set<Listener>();

  register(): void {
    game.settings?.register(MODULE_ID, SETTING, {
      scope: "world",
      config: false,
      type: Object,
      default: {},
      onChange: () => this.reload()
    });
  }

  reload(): void {
    const previous = this.#state;
    try {
      const next = parseState(game.settings?.get(MODULE_ID, SETTING));
      this.#error = null;
      // Même révision et même contenu : écho de notre propre écriture. Deux MJ en bascule peuvent
      // écrire la même révision : on suit alors la dernière valeur stockée pour converger.
      if (
        this.#loaded &&
        next.revision === previous.revision &&
        JSON.stringify(next) === JSON.stringify(previous)
      )
        return;
      this.#state = next;
      this.#loaded = true;
    } catch (error) {
      this.#error = error instanceof Error ? error.message : String(error);
      console.error(`${MODULE_ID} | État illisible, écritures suspendues`, error);
      if (game.user?.isGM)
        ui.notifications?.error(
          t("Navigation galactique : état illisible ({error}).", { error: String(this.#error) })
        );
      return;
    }
    for (const listener of this.#listeners) listener(this.#state, previous);
  }

  get state(): PrivateState {
    return this.#state;
  }

  get error(): string | null {
    return this.#error;
  }

  async write(state: PrivateState): Promise<void> {
    if (this.#error) throw new Error(N_("État illisible : écriture suspendue."));
    await game.settings?.set(
      MODULE_ID,
      SETTING,
      structuredClone(state) as unknown as Partial<Record<string, unknown>>
    );
    // La commande suivante de la file doit partir de l'état écrit.
    if (this.#state.revision < state.revision) this.reload();
  }

  subscribe(listener: Listener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}
