const expo = require("eslint-config-expo/flat");
const tsParser = require("@typescript-eslint/parser");
const tsPlugin = require("@typescript-eslint/eslint-plugin");

module.exports = [
  ...expo,
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: tsParser
    },
    plugins: {
      "@typescript-eslint": tsPlugin
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "import/no-default-export": "error"
    }
  },
  {
    files: ["src/app/**/*.tsx", "src/types/**/*.d.ts"],
    rules: {
      "import/no-default-export": "off"
    }
  }
];
