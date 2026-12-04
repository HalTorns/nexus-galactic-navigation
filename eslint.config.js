import js from "@eslint/js";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier";
import globals from "globals";

export default tseslint.config(
  { ignores: ["dist/**", "build/**", "node_modules/**"] },
  { files: ["scripts/**/*.mjs"], languageOptions: { globals: { ...globals.node } } },
  // Harnais Playwright des prototypes : Node + code évalué dans la page Foundry.
  {
    files: ["tools/**/*.mjs"],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
        game: "readonly",
        foundry: "readonly",
        canvas: "readonly",
        ui: "readonly",
        Actor: "readonly",
        Item: "readonly",
        User: "readonly",
        Scene: "readonly",
        JournalEntry: "readonly",
        Hooks: "readonly",
        fromUuid: "readonly",
        fromUuidSync: "readonly"
      }
    }
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ["src/**/*.ts"], languageOptions: { globals: { ...globals.browser } } },
  prettier
);
