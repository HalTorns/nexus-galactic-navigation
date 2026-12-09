import { t } from "../i18n";

/**
 * Réglages communs du bouton flottant (HalTorns 2026-12-09) : afficher (C1), taille (C2),
 * réinitialiser la position (C3, bouton dans la configuration).
 */
const MODULE = "nexus-galactic-navigation";
export const FAB_SIZES = { small: 48, medium: 64, large: 80 } as const;
export type FabSize = keyof typeof FAB_SIZES;

export function registerFabSettings(onChange: () => void, onReset: () => Promise<void>) {
  const settings = game.settings;
  if (!settings) return;
  settings.register(
    MODULE as never,
    "fabVisible" as never,
    {
      name: t("Afficher le bouton flottant"),
      hint: t("Affiche le bouton déplaçable qui ouvre le module."),
      scope: "client",
      config: true,
      type: Boolean,
      default: true,
      onChange
    } as never
  );
  settings.register(
    MODULE as never,
    "fabSize" as never,
    {
      name: t("Taille du bouton flottant"),
      scope: "client",
      config: true,
      type: String,
      choices: {
        small: t("Petit (48 px)"),
        medium: t("Moyen (64 px)"),
        large: t("Grand (80 px)")
      },
      default: "medium",
      onChange
    } as never
  );
  class ResetFabPosition extends foundry.applications.api.ApplicationV2 {
    override async render(): Promise<this> {
      await onReset(); // le message n'apparaît qu'une fois la position effacée
      ui.notifications?.info(t("Position du bouton flottant réinitialisée."));
      return this;
    }
  }
  settings.registerMenu(
    MODULE as never,
    "fabReset" as never,
    {
      name: t("Position du bouton flottant"),
      label: t("Réinitialiser la position"),
      hint: t(
        "Replace le bouton flottant à sa position par défaut (utile s'il est sorti de l'écran)."
      ),
      icon: "fa-solid fa-arrows-to-dot",
      type: ResetFabPosition,
      restricted: false
    } as never
  );
}

function read<T>(key: string, fallback: T): T {
  try {
    return (game.settings?.get(MODULE as never, key as never) as T | undefined) ?? fallback;
  } catch {
    return fallback;
  }
}

export const fabVisible = () => read("fabVisible", true);
export const fabSizePx = () => FAB_SIZES[read<FabSize>("fabSize", "medium")] ?? 64;
