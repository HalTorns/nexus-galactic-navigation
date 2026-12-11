import en from "../public/lang/en.json";
import fr from "../public/lang/fr.json";
import enStrings from "./i18n/en-strings.json";

/**
 * Traduction (HalTorns 2026-12-09) : réglage client « Langue / Language ».
 * - `loc("XX.Clé")` : clés structurées de `public/lang/*.json` ;
 * - `t("Texte français", { n })` : le texte français sert de clé ; `src/i18n/en-strings.json`
 *   donne l'anglais. Repli sur le français si une traduction manque.
 */
export type Lang = "fr" | "en";
const MODULE = "nexus-galactic-navigation";
const KEYS: Record<Lang, unknown> = { fr, en };
const STRINGS: Record<string, string> = enStrings;

/** Automatique : français si Foundry est en français, sinon anglais. */
export function resolveLang(choice: unknown, foundryLang: string | undefined): Lang {
  if (choice === "fr" || choice === "en") return choice;
  return foundryLang?.toLowerCase().startsWith("fr") ? "fr" : "en";
}

let cached: Lang | null = null;
/** Vrai après le hook « i18nInit » : la langue de Foundry est alors connue. */
let ready = false;
export function currentLang(): Lang {
  if (cached) return cached;
  // Avant i18nInit (enregistrement des réglages) : textes source en français, retraduits ensuite.
  if (typeof game === "undefined" || !ready) return "fr";
  let choice: unknown;
  try {
    choice = game.settings?.get(MODULE as never, "language" as never);
  } catch {
    choice = "auto";
  }
  cached = resolveLang(choice, game.i18n?.lang);
  return cached;
}
export const setLang = (lang: Lang | null) => (cached = lang);

export function registerLanguageSetting() {
  game.settings?.register(
    MODULE as never,
    "language" as never,
    {
      name: "Langue / Language",
      hint: t(
        "Langue de l'interface du module. Automatique : suit la langue de Foundry (anglais si ce n'est pas le français). Nécessite un rechargement."
      ),
      scope: "client",
      config: true,
      type: String,
      choices: { auto: t("Automatique (langue de Foundry)"), fr: "Français", en: "English" },
      default: "auto",
      requiresReload: true
    } as never
  );
}

type SettingLabels = {
  namespace?: string;
  name?: unknown;
  hint?: unknown;
  label?: unknown;
  choices?: unknown;
};

/**
 * Hook « i18nInit » : la langue est connue ; les libellés des réglages (enregistrés en français
 * pendant « init ») sont traduits dans la langue choisie.
 */
export function initLanguage() {
  ready = true;
  cached = null;
  const tr = (value: unknown) => (typeof value === "string" ? t(value) : value);
  const all = game.settings as unknown as {
    settings?: Map<string, SettingLabels>;
    menus?: Map<string, SettingLabels>;
  };
  for (const map of [all.settings, all.menus]) {
    for (const [id, config] of map ?? []) {
      if (!id.startsWith(`${MODULE}.`)) continue;
      config.name = tr(config.name);
      config.hint = tr(config.hint);
      config.label = tr(config.label);
      if (config.choices && typeof config.choices === "object")
        config.choices = Object.fromEntries(
          Object.entries(config.choices).map(([key, value]) => [key, tr(value)])
        );
    }
  }
}

const format = (text: string, data?: Record<string, string | number>) =>
  data ? text.replace(/\{(\w+)\}/g, (all, name: string) => String(data[name] ?? all)) : text;

/** Marque un texte traduit plus tard, à l’affichage (messages passés par le réseau). */
export const N_ = (french: string): string => french;

/**
 * Message (erreur du domaine, réponse du MJ) : traduction exacte, sinon phrase par phrase
 * (« A. B. » → « A’. B’. »), sinon le texte tel quel.
 */
export function tr(message: string): string {
  if (currentLang() === "fr") return message;
  if (STRINGS[message]) return STRINGS[message];
  const one = (part: string) => {
    const bare = part.replace(/\.$/, "");
    return STRINGS[part] ?? (STRINGS[bare] ? `${STRINGS[bare]}.` : part);
  };
  const parts = message.split(/(?<=\.) /);
  return parts.length > 1 ? parts.map(one).join(" ") : message;
}

/** Texte français → langue choisie. */
export const t = (french: string, data?: Record<string, string | number>): string =>
  format(currentLang() === "en" ? (STRINGS[french] ?? french) : french, data);

function lookup(dict: unknown, key: string): string | undefined {
  let node: unknown = dict;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : undefined;
}

/** Clé structurée → langue choisie. */
export const loc = (key: string): string =>
  lookup(KEYS[currentLang()], key) ?? lookup(fr, key) ?? key;
