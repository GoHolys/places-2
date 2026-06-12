import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateBackendPreferencesSchemaText,
  validateMobilePreferencesSchemaText,
  validatePreferencesContract
} from "./validate-preferences-contract.mjs";

test("accepts the preferences contract", () => {
  assert.deepEqual(validatePreferencesContract({ root: fixtureRoot() }), []);
});

test("rejects strict mobile preference response schemas", () => {
  const errors = validateMobilePreferencesSchemaText(
    sourceText("mobile/src/modules/preferences/preferences.schemas.ts")
      .replace(
        "export const preferencesSchema = preferencesBaseSchema.strip();",
        "export const preferencesSchema = preferencesBaseSchema.strict();"
      )
      .replace(
        "export const preferencesUpdateSchema = preferencesBaseSchema;",
        "export const preferencesUpdateSchema = preferencesSchema;"
      )
  );

  assert.deepEqual(errors, [
    "Mobile preference responses must strip additive server fields instead of failing closed.",
    "Mobile preference updates must use the strict base schema."
  ]);
});

test("rejects mobile schemas that drop editable preference fields", () => {
  const errors = validateMobilePreferencesSchemaText(
    sourceText("mobile/src/modules/preferences/preferences.schemas.ts")
      .replace("  food_restrictions: z\n", "  dietary_preferences: z\n")
      .replace("  accessibility_needs: accessibilityNeedsSchema,\n", "")
  );

  assert.deepEqual(errors, [
    "Mobile preferences must define a strict base schema with every editable preference field."
  ]);
});

test("rejects backend schemas that drop editable preference fields", () => {
  const errors = validateBackendPreferencesSchemaText(
    sourceText("backend/app/modules/preferences/preferences_schemas.py")
      .replaceAll("    food_restrictions: list[str] = Field(default_factory=list, max_length=30)\n", "")
      .replaceAll("    accessibility_needs: dict[str, str] = Field(default_factory=dict)\n", "")
  );

  assert.deepEqual(errors, [
    "Backend preference responses must expose every editable preference field.",
    "Backend preference updates must accept every editable preference field."
  ]);
});

test("validates preferences contract from a root directory", () => {
  assert.deepEqual(validatePreferencesContract({ root: fixtureRoot() }), []);
});

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "places-preferences-contract-"));
  for (const relativePath of [
    "mobile/src/modules/preferences/preferences.schemas.ts",
    "backend/app/modules/preferences/preferences_schemas.py"
  ]) {
    writeFixture(root, relativePath, sourceText(relativePath));
  }
  return root;
}

function writeFixture(root, relativePath, text) {
  const path = join(root, relativePath);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function sourceText(relativePath) {
  return readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
}
