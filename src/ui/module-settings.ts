import { MODULE_ID, TRAVEL_SECONDS, travelMsFor } from "../domain";
import { t } from "../i18n";

declare global {
  interface SettingConfig {
    "nexus-galactic-navigation.travelSeconds": number;
    "nexus-galactic-navigation.chatMessages": boolean;
    "nexus-galactic-navigation.reducedMotion": boolean;
  }
}

/** Réglages validés par HalTorns (2026-12-09) : G1 durée, G2 messages de chat, G3 animations réduites. */
export function registerModuleSettings() {
  game.settings?.register(MODULE_ID, "travelSeconds", {
    name: t("Durée d'un voyage (secondes)"),
    hint: t("Temps de déplacement du vaisseau sur la carte, de 2 à 10 secondes."),
    scope: "world",
    config: true,
    type: Number,
    range: { min: TRAVEL_SECONDS.min, max: TRAVEL_SECONDS.max, step: 1 },
    default: TRAVEL_SECONDS.default
  } as never);
  game.settings?.register(MODULE_ID, "chatMessages", {
    name: t("Messages de voyage dans le chat"),
    hint: t(
      "Publie un message dans le chat à l'arrivée du vaisseau et en cas de voyage interrompu."
    ),
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });
  game.settings?.register(MODULE_ID, "reducedMotion", {
    name: t("Animations réduites"),
    hint: t(
      "Supprime les effets animés (onde d'impact, pulsations, traits animés). Le déplacement du vaisseau reste visible."
    ),
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    onChange: applyReducedMotion
  });
}

function read<T>(key: string, fallback: T): T {
  try {
    return (game.settings?.get(MODULE_ID, key as never) as T | undefined) ?? fallback;
  } catch {
    return fallback;
  }
}

export const travelMs = () => travelMsFor(read("travelSeconds", TRAVEL_SECONDS.default));
export const chatMessagesEnabled = () => read("chatMessages", false);
export const reducedMotion = () => read("reducedMotion", false);

/** Classe sur <body> : la feuille de style coupe les animations du module. */
export function applyReducedMotion() {
  document.body.classList.toggle("ngn-reduced-motion", reducedMotion());
}
