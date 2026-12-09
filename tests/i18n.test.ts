import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "../public/lang/en.json";
import fr from "../public/lang/fr.json";
import enStrings from "../src/i18n/en-strings.json";
import { resolveLang } from "../src/i18n";

const keys = (node: unknown, prefix = ""): string[] =>
  typeof node === "object" && node !== null
    ? Object.entries(node).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k))
    : [prefix];

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });

/** Textes passés à t("…") ou au helper Handlebars : tous doivent avoir une traduction anglaise. */
function usedStrings(): string[] {
  const found = new Set<string>();
  const sources = [
    ...files("src"),
    ...(statSync("public").isDirectory() ? files("public") : [])
  ].filter((f) => /\.(ts|hbs)$/.test(f) && !f.endsWith(".test.ts") && !f.endsWith("i18n.ts"));
  for (const file of sources) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/\b(?:t|N_)\(\s*"((?:[^"\\]|\\.)*)"/g))
      found.add(JSON.parse(`"${m[1]}"`) as string);
    for (const m of text.matchAll(/\{\{ngnT "([^"]*)"/g)) found.add(m[1]!);
  }
  return [...found];
}

describe("traduction", () => {
  it("automatique : français si Foundry est en français, sinon anglais", () => {
    expect(resolveLang("auto", "fr")).toBe("fr");
    expect(resolveLang("auto", "en")).toBe("en");
    expect(resolveLang("auto", "de")).toBe("en");
    expect(resolveLang("en", "fr")).toBe("en");
    expect(resolveLang("fr", "en")).toBe("fr");
  });

  it("en.json contient toutes les clés de fr.json", () => {
    const english = new Set(keys(en));
    expect(keys(fr).filter((k) => !english.has(k))).toEqual([]);
  });

  it("chaque texte traduisible a sa version anglaise", () => {
    const dict = enStrings as Record<string, string>;
    expect(usedStrings().filter((s) => !dict[s])).toEqual([]);
  });
});
