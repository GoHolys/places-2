import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateBackendSchemaContract,
  validateNoDirectBaseModelText,
  validateStrictModelText
} from "./validate-backend-schema-contract.mjs";

test("accepts backend schemas that use StrictModel", () => {
  const root = fixtureRoot({
    "backend/app/modules/example/example_schemas.py": `
from app.modules.schema_validation import StrictModel

class ExampleResponse(StrictModel):
    ok: bool
`
  });

  assert.deepEqual(validateBackendSchemaContract({ root }), []);
});

test("rejects direct BaseModel imports and inheritance", () => {
  const errors = validateNoDirectBaseModelText({
    relPath: "backend/app/modules/example/example_schemas.py",
    text: `
from pydantic import BaseModel, Field

class ExampleResponse(BaseModel):
    ok: bool
`
  });

  assert.deepEqual(errors, [
    "backend/app/modules/example/example_schemas.py:2 must import StrictModel instead of BaseModel.",
    "backend/app/modules/example/example_schemas.py:4 must inherit from StrictModel instead of BaseModel."
  ]);
});

test("rejects StrictModel definitions without forbidden extras", () => {
  const errors = validateStrictModelText(`
from pydantic import BaseModel, ConfigDict

STRICT_MODEL_CONFIG = ConfigDict(extra="ignore")

class StrictModel(BaseModel):
    pass
`);

  assert.deepEqual(errors, [
    "StrictModel must use ConfigDict(extra=\"forbid\").",
    "StrictModel must assign model_config = STRICT_MODEL_CONFIG."
  ]);
});

test("validates backend schema contract from a root directory", () => {
  const root = fixtureRoot({
    "backend/app/modules/example/example_schemas.py": `
from pydantic import BaseModel

class ExampleResponse(BaseModel):
    ok: bool
`
  });

  assert.deepEqual(validateBackendSchemaContract({ root }), [
    "backend/app/modules/example/example_schemas.py:2 must import StrictModel instead of BaseModel.",
    "backend/app/modules/example/example_schemas.py:4 must inherit from StrictModel instead of BaseModel."
  ]);
});

function fixtureRoot(files) {
  const root = mkdtempSync(join(tmpdir(), "places-backend-schema-contract-"));
  mkdirSync(join(root, "backend", "app", "modules"), { recursive: true });
  writeFileSync(
    join(root, "backend", "app", "modules", "schema_validation.py"),
    `
from pydantic import BaseModel, ConfigDict

STRICT_MODEL_CONFIG = ConfigDict(extra="forbid")

class StrictModel(BaseModel):
    model_config = STRICT_MODEL_CONFIG
`
  );
  for (const [relPath, text] of Object.entries(files)) {
    const fullPath = join(root, ...relPath.split("/"));
    mkdirSync(fullPath.split(/[/\\]/).slice(0, -1).join("/"), { recursive: true });
    writeFileSync(fullPath, text);
  }
  return root;
}
