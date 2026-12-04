const { ApplicationV2 } = foundry.applications.api;

/**
 * Fenêtre ApplicationV2 construite en DOM : le contenu est créé une fois (`build`) puis mis à jour
 * en place (`update`) pour conserver la caméra, la sélection et le focus lors des mises à jour réseau.
 */
export abstract class DomApplication extends ApplicationV2 {
  #built = false;

  protected abstract build(content: HTMLElement): void;
  protected abstract update(): void;
  protected teardown(): void {}

  protected override _renderHTML(): Promise<null> {
    return Promise.resolve(null);
  }

  protected override _replaceHTML(_result: unknown, content: HTMLElement): void {
    if (!this.#built) {
      content.replaceChildren();
      this.build(content);
      this.#built = true;
    }
    this.update();
  }

  /** Met à jour le contenu sans re-rendu complet de la fenêtre. */
  refresh(): void {
    if (this.rendered && this.#built) this.update();
  }

  protected override _onClose(
    options: Parameters<foundry.applications.api.ApplicationV2["_onClose"]>[0]
  ) {
    this.#built = false;
    this.teardown();
    return super._onClose(options);
  }
}
