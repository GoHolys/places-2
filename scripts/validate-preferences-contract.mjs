#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const errors = validatePreferencesContract({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`preferences_contract_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("preferences_contract_ok");
}

export function validatePreferencesContract({ root }) {
  const mobileSchemaPath = resolve(
    root,
    "mobile",
    "src",
    "modules",
    "preferences",
    "preferences.schemas.ts"
  );
  const backendSchemaPath = resolve(
    root,
    "backend",
    "app",
    "modules",
    "preferences",
    "preferences_schemas.py"
  );
  const errors = [];

  if (!existsSync(mobileSchemaPath)) {
    errors.push("mobile/src/modules/preferences/preferences.schemas.ts is required.");
  }
  if (!existsSync(backendSchemaPath)) {
    errors.push("backend/app/modules/preferences/preferences_schemas.py is required.");
  }
  if (errors.length > 0) {
    return errors;
  }

  return [
    ...validateMobilePreferencesSchemaText(readFileSync(mobileSchemaPath, "utf8")),
    ...validateBackendPreferencesSchemaText(readFileSync(backendSchemaPath, "utf8"))
  ];
}

export function validateMobilePreferencesSchemaText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/export\s+const\s+interestOptions\s*=\s*\[[\s\S]*["']culture["'][\s\S]*["']food["'][\s\S]*["']nightlife["'][\s\S]*["']nature["'][\s\S]*["']hidden_gems["'][\s\S]*["']shopping["'][\s\S]*["']family["'][\s\S]*["']romantic["'][\s\S]*["']budget["'][\s\S]*["']photo_spots["'][\s\S]*\]\s+as\s+const/, "Mobile preferences must expose all plan-defined travel-style interests."],
    [/const\s+preferencesBaseSchema\s*=\s*z\.object\([\s\S]*interests:[\s\S]*budget_preference:[\s\S]*walking_preference:[\s\S]*travel_pace:[\s\S]*language_code:[\s\S]*accessibility_needs:[\s\S]*avoided_categories:[\s\S]*food_restrictions:[\s\S]*\)\.strict\(\)/, "Mobile preferences must define a strict base schema with every editable preference field."],
    [/export\s+const\s+preferencesSchema\s*=\s*preferencesBaseSchema\.strip\(\)/, "Mobile preference responses must strip additive server fields instead of failing closed."],
    [/export\s+const\s+preferencesUpdateSchema\s*=\s*preferencesBaseSchema\b/, "Mobile preference updates must use the strict base schema."],
    [/const\s+languageCodeSchema\s*=\s*z[\s\S]*trim\(\)\.toLowerCase\(\)\.replaceAll\(["']_["'],\s*["']-["']\)[\s\S]*regex\(\/\^\[a-z\]\{2,3\}\(-\[a-z0-9\]\{2,4\}\)\?\$\/\)/, "Mobile preferences must normalize and bound language codes."],
    [/function\s+normalizeStringList\([\s\S]*stripped\s*=\s*value\.trim\(\)[\s\S]*stripped\.length\s*>\s*maxFreeFormPreferenceLength[\s\S]*dedupeKey\s*=\s*stripped\.toLowerCase\(\)[\s\S]*normalized\.push\(stripped\)/, "Mobile preferences must trim, bound, and dedupe free-form preference lists."],
    [/const\s+accessibilityNeedsSchema\s*=\s*z\.record\(z\.string\(\)\)\.transform\([\s\S]*keys\.length\s*>\s*maxAccessibilityNeeds[\s\S]*rawKey\.trim\(\)[\s\S]*rawValue\.trim\(\)[\s\S]*keys must be unique after trimming/, "Mobile preferences must normalize and bound accessibility needs."]
  ]);

  return errors;
}

export function validateBackendPreferencesSchemaText(text) {
  const errors = [];
  const responseClass = classBody(text, "PreferencesResponse");
  const updateClass = classBody(text, "PreferencesUpdate");

  requireAllPatterns(errors, text, [
    [/Interest\s*=\s*Literal\[[\s\S]*["']culture["'][\s\S]*["']food["'][\s\S]*["']nightlife["'][\s\S]*["']nature["'][\s\S]*["']hidden_gems["'][\s\S]*["']shopping["'][\s\S]*["']family["'][\s\S]*["']romantic["'][\s\S]*["']budget["'][\s\S]*["']photo_spots["'][\s\S]*\]/, "Backend preferences must enumerate all plan-defined travel-style interests."],
    [/normalize_language_code_value\(value\)/, "Backend preferences must normalize language codes."],
    [/def\s+normalize_accessibility_needs\(value:\s*dict\[str,\s*str\]\)\s*->\s*dict\[str,\s*str\]:[\s\S]*len\(value\)\s*>\s*MAX_ACCESSIBILITY_NEEDS[\s\S]*raw_key\.strip\(\)[\s\S]*raw_value\.strip\(\)[\s\S]*keys must be unique after trimming/, "Backend preferences must normalize and bound accessibility needs."],
    [/normalize_string_list\([\s\S]*field_name\s*=\s*["']avoided_categories["'][\s\S]*max_item_length\s*=\s*80[\s\S]*unique\s*=\s*True/, "Backend preferences must normalize avoided categories."],
    [/normalize_string_list\([\s\S]*field_name\s*=\s*["']food_restrictions["'][\s\S]*max_item_length\s*=\s*80[\s\S]*unique\s*=\s*True/, "Backend preferences must normalize food restrictions."]
  ]);

  if (!backendPreferenceFieldsPattern().test(responseClass)) {
    errors.push("Backend preference responses must expose every editable preference field.");
  }
  if (!backendPreferenceFieldsPattern().test(updateClass)) {
    errors.push("Backend preference updates must accept every editable preference field.");
  }

  return errors;
}

function backendPreferenceFieldsPattern() {
  return /interests:[\s\S]*budget_preference:[\s\S]*walking_preference:[\s\S]*travel_pace:[\s\S]*language_code:[\s\S]*accessibility_needs:[\s\S]*avoided_categories:[\s\S]*food_restrictions:/;
}

function classBody(text, className) {
  const pattern = new RegExp(`^class\\s+${className}\\([^)]*\\):\\n([\\s\\S]*?)(?=^class\\s|^def\\s|\\z)`, "m");
  return pattern.exec(text)?.[1] ?? "";
}

function requireAllPatterns(errors, text, requiredPatterns) {
  for (const [pattern, message] of requiredPatterns) {
    requirePattern(errors, text, pattern, message);
  }
}

function requirePattern(errors, text, pattern, message) {
  if (!pattern.test(text)) {
    errors.push(message);
  }
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
