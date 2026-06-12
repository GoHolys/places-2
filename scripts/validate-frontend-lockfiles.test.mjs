import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { validateFrontendLockfiles } from "./validate-frontend-lockfiles.mjs";

test("accepts committed package-lock files for frontend apps", () => {
  const root = fixtureRoot({
    mobile: frontendAppFiles("smart-tourist-discovery-mobile"),
    admin: frontendAppFiles("smart-tourist-discovery-admin")
  });

  assert.deepEqual(validateFrontendLockfiles({ root }), []);
});

test("rejects missing package-lock files before npm ci runs", () => {
  const root = fixtureRoot({
    mobile: { "package.json": packageJson("smart-tourist-discovery-mobile") },
    admin: frontendAppFiles("smart-tourist-discovery-admin")
  });

  assert.deepEqual(validateFrontendLockfiles({ root }), [
    "mobile/package-lock.json is required before npm ci can run."
  ]);
});

test("rejects unsupported package-manager lockfiles", () => {
  const root = fixtureRoot({
    mobile: {
      ...frontendAppFiles("smart-tourist-discovery-mobile"),
      "pnpm-lock.yaml": ""
    },
    admin: {
      ...frontendAppFiles("smart-tourist-discovery-admin"),
      "npm-shrinkwrap.json": ""
    }
  });

  assert.deepEqual(validateFrontendLockfiles({ root }), [
    "mobile uses npm/package-lock.json, so remove unsupported lockfiles: pnpm-lock.yaml.",
    "admin uses npm/package-lock.json, so remove unsupported lockfiles: npm-shrinkwrap.json."
  ]);
});

test("can validate a focused app list", () => {
  const root = fixtureRoot({
    mobile: { "package.json": packageJson("smart-tourist-discovery-mobile") },
    admin: frontendAppFiles("smart-tourist-discovery-admin")
  });

  assert.deepEqual(validateFrontendLockfiles({ root, apps: ["admin"] }), []);
});

test("rejects malformed or stale package-lock files", () => {
  const root = fixtureRoot({
    mobile: {
      "package.json": packageJson("smart-tourist-discovery-mobile"),
      "package-lock.json": packageLock("wrong-mobile-name", {
        dependencies: { react: "^18.0.0" }
      })
    },
    admin: {
      "package.json": packageJson("smart-tourist-discovery-admin"),
      "package-lock.json": JSON.stringify({
        name: "smart-tourist-discovery-admin",
        version: "0.1.0",
        lockfileVersion: 2,
        packages: {}
      })
    }
  });

  assert.deepEqual(validateFrontendLockfiles({ root }), [
    "mobile/package-lock.json root package name must match package.json.",
    "mobile/package-lock.json root dependencies must match package.json.",
    "admin/package-lock.json must use npm lockfileVersion 3.",
    "admin/package-lock.json must include the root package entry."
  ]);
});

test("rejects package-lock files missing direct package entries", () => {
  const root = fixtureRoot({
    mobile: {
      "package.json": packageJson("smart-tourist-discovery-mobile"),
      "package-lock.json": packageLock("smart-tourist-discovery-mobile", {}, {
        omitPackages: ["zod", "typescript"]
      })
    },
    admin: frontendAppFiles("smart-tourist-discovery-admin")
  });

  assert.deepEqual(validateFrontendLockfiles({ root, apps: ["mobile"] }), [
    "mobile/package-lock.json must include locked package entries for direct dependencies: typescript, zod."
  ]);
});

test("rejects direct package entries without reproducible resolved metadata", () => {
  const root = fixtureRoot({
    mobile: {
      "package.json": packageJson("smart-tourist-discovery-mobile"),
      "package-lock.json": packageLock("smart-tourist-discovery-mobile", {}, {
        packageOverrides: {
          react: {
            version: "19.1.0"
          }
        }
      })
    },
    admin: frontendAppFiles("smart-tourist-discovery-admin")
  });

  assert.deepEqual(validateFrontendLockfiles({ root, apps: ["mobile"] }), [
    "mobile/package-lock.json direct dependency react must include version, resolved URL, and integrity."
  ]);
});

function fixtureRoot(appFiles) {
  const root = mkdtempSync(join(tmpdir(), "places-lockfiles-"));
  for (const [appName, filesByName] of Object.entries(appFiles)) {
    const appDirectory = join(root, appName);
    mkdirSync(appDirectory);
    for (const [fileName, text] of Object.entries(filesByName)) {
      writeFileSync(join(appDirectory, fileName), text);
    }
  }
  return root;
}

function frontendAppFiles(name) {
  return {
    "package.json": packageJson(name),
    "package-lock.json": packageLock(name)
  };
}

function packageJson(name) {
  return JSON.stringify(
    {
      name,
      version: "0.1.0",
      private: true,
      dependencies: { react: "^19.1.0", zod: "^3.23.8" },
      devDependencies: { typescript: "~5.9.0" }
    },
    null,
    2
  );
}

function packageLock(name, rootOverrides = {}, options = {}) {
  const packages = {
    "": {
      name,
      version: "0.1.0",
      dependencies: { react: "^19.1.0", zod: "^3.23.8" },
      devDependencies: { typescript: "~5.9.0" },
      ...rootOverrides
    }
  };
  for (const [dependencyName, version] of Object.entries({
    react: "19.1.0",
    zod: "3.23.8",
    typescript: "5.9.0"
  })) {
    if (options.omitPackages?.includes(dependencyName)) {
      continue;
    }
    packages[`node_modules/${dependencyName}`] =
      options.packageOverrides?.[dependencyName] ?? lockedPackage(dependencyName, version);
  }

  return JSON.stringify(
    {
      name,
      version: "0.1.0",
      lockfileVersion: 3,
      requires: true,
      packages
    },
    null,
    2
  );
}

function lockedPackage(name, version) {
  return {
    version,
    resolved: `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`,
    integrity: `sha512-${name.replaceAll("-", "")}`
  };
}
