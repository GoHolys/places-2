import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  schemaChainIncludesStrict,
  validateZodStrictSchemas,
  validateZodStrictSchemasText
} from "./validate-zod-strict-schemas.mjs";

test("accepts strict production Zod object schemas", () => {
  const root = fixtureRoot({
    "mobile/src/schema.ts": `
      import { z } from "zod";
      export const responseSchema = z.object({
        nested: z.object({ ok: z.boolean() }).strict()
      }).strict();
    `,
    "admin/src/schema.ts": `
      import { z } from "zod";
      export const responseSchema = z.object({ ok: z.boolean() })
        .strict()
        .transform((value) => value);
    `
  });

  assert.deepEqual(validateZodStrictSchemas({ root }), []);
});

test("rejects permissive production Zod object schemas", () => {
  const errors = validateZodStrictSchemasText({
    relPath: "mobile/src/schema.ts",
    text: `
      import { z } from "zod";
      export const responseSchema = z.object({ ok: z.boolean() });
    `
  });

  assert.deepEqual(errors, [
    "mobile/src/schema.ts:3 z.object schemas must use .strict()."
  ]);
});

test("ignores test-only Zod object fixtures", () => {
  const root = fixtureRoot({
    "mobile/src/schema.test.ts": `
      import { z } from "zod";
      apiRequest("/preferences/me", z.object({ ok: z.literal(true) }));
    `,
    "admin/src/schema.ts": `
      import { z } from "zod";
      export const responseSchema = z.object({ ok: z.boolean() }).strict();
    `
  });

  assert.deepEqual(validateZodStrictSchemas({ root }), []);
});

test("detects unterminated Zod object schemas", () => {
  const errors = validateZodStrictSchemasText({
    relPath: "admin/src/schema.ts",
    text: "export const responseSchema = z.object({ ok: z.boolean();"
  });

  assert.deepEqual(errors, [
    "admin/src/schema.ts:1 has an unterminated z.object schema."
  ]);
});

test("recognizes strict within chained schema methods", () => {
  assert.equal(schemaChainIncludesStrict(".strict().transform((value) => value);", 0), true);
  assert.equal(schemaChainIncludesStrict(".transform((value) => value).strict();", 0), true);
  assert.equal(schemaChainIncludesStrict(".transform((value) => value);", 0), false);
});

function fixtureRoot(files) {
  const root = mkdtempSync(join(tmpdir(), "places-zod-strict-"));
  mkdirSync(join(root, "mobile", "src"), { recursive: true });
  mkdirSync(join(root, "admin", "src"), { recursive: true });
  for (const [relPath, text] of Object.entries(files)) {
    const fullPath = join(root, ...relPath.split("/"));
    mkdirSync(fullPath.split(/[/\\]/).slice(0, -1).join("/"), { recursive: true });
    writeFileSync(fullPath, text);
  }
  return root;
}
