#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_APPS = ["mobile", "admin"];

if (isMainModule(import.meta.url)) {
  const errors = validateFrontendLockfiles({
    root: process.cwd(),
    apps: process.argv.slice(2)
  });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`lockfile_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("frontend_lockfiles_ok");
}

export function validateFrontendLockfiles({ root, apps = [] }) {
  const appNames = apps.length > 0 ? apps : DEFAULT_APPS;
  const errors = [];
  for (const appName of appNames) {
    const appDirectory = resolve(root, appName);
    if (!existsSync(resolve(appDirectory, "package.json"))) {
      errors.push(`${appName}/package.json is required.`);
      continue;
    }
    const packagePath = resolve(appDirectory, "package.json");
    const lockfilePath = resolve(appDirectory, "package-lock.json");
    const hasPackageLock = existsSync(lockfilePath);
    const unsupportedLocks = [
      "npm-shrinkwrap.json",
      "yarn.lock",
      "pnpm-lock.yaml",
      "bun.lock",
      "bun.lockb"
    ].filter((name) => existsSync(resolve(appDirectory, name)));

    if (!hasPackageLock) {
      errors.push(`${appName}/package-lock.json is required before npm ci can run.`);
    } else {
      errors.push(
        ...validatePackageLock({
          appName,
          packageText: readFileSync(packagePath, "utf8"),
          lockfileText: readFileSync(lockfilePath, "utf8")
        }),
      );
    }
    if (unsupportedLocks.length > 0) {
      const unsupportedLockList = unsupportedLocks.join(", ");
      errors.push(
        `${appName} uses npm/package-lock.json, so remove unsupported lockfiles: ${unsupportedLockList}.`,
      );
    }
  }
  return errors;
}

export function validatePackageLock({ appName, packageText, lockfileText }) {
  const errors = [];
  const packageJson = parseJson(`${appName}/package.json`, packageText, errors);
  const packageLock = parseJson(`${appName}/package-lock.json`, lockfileText, errors);
  if (!packageJson || !packageLock) {
    return errors;
  }
  if (packageLock.lockfileVersion !== 3) {
    errors.push(`${appName}/package-lock.json must use npm lockfileVersion 3.`);
  }
  const rootPackage = packageLock.packages?.[""];
  if (!rootPackage || typeof rootPackage !== "object") {
    errors.push(`${appName}/package-lock.json must include the root package entry.`);
    return errors;
  }
  if (rootPackage.name !== packageJson.name) {
    errors.push(`${appName}/package-lock.json root package name must match package.json.`);
  }
  if (rootPackage.version !== packageJson.version) {
    errors.push(`${appName}/package-lock.json root package version must match package.json.`);
  }
  for (const field of ["dependencies", "devDependencies"]) {
    if (!sameDependencyMap(packageJson[field], rootPackage[field])) {
      errors.push(`${appName}/package-lock.json root ${field} must match package.json.`);
    }
  }
  errors.push(...validateDirectDependencyEntries(appName, packageJson, packageLock.packages));
  return errors;
}

function parseJson(path, text, errors) {
  try {
    return JSON.parse(text);
  } catch {
    errors.push(`${path} must be valid JSON.`);
    return null;
  }
}

function sameDependencyMap(left, right) {
  const normalizedLeft = left ?? {};
  const normalizedRight = right ?? {};
  if (!isPlainObject(normalizedLeft) || !isPlainObject(normalizedRight)) {
    return false;
  }
  return JSON.stringify(sortObject(normalizedLeft)) === JSON.stringify(sortObject(normalizedRight));
}

function validateDirectDependencyEntries(appName, packageJson, packages) {
  const errors = [];
  if (!isPlainObject(packages)) {
    return errors;
  }
  const directDependencyNames = [
    ...Object.keys(packageJson.dependencies ?? {}),
    ...Object.keys(packageJson.devDependencies ?? {})
  ].sort((left, right) => left.localeCompare(right));
  const missingEntries = directDependencyNames.filter(
    (name) => !isPlainObject(packages[`node_modules/${name}`])
  );
  if (missingEntries.length > 0) {
    errors.push(
      `${appName}/package-lock.json must include locked package entries for direct dependencies: ${missingEntries.join(", ")}.`
    );
  }

  for (const name of directDependencyNames) {
    const entry = packages[`node_modules/${name}`];
    if (isPlainObject(entry) && !validLockedPackageEntry(entry)) {
      errors.push(
        `${appName}/package-lock.json direct dependency ${name} must include version, resolved URL, and integrity.`
      );
    }
  }
  return errors;
}

function validLockedPackageEntry(entry) {
  return (
    typeof entry.version === "string" &&
    entry.version.trim().length > 0 &&
    typeof entry.resolved === "string" &&
    /^https:\/\//i.test(entry.resolved) &&
    typeof entry.integrity === "string" &&
    /^(sha512|sha384|sha256)-/.test(entry.integrity)
  );
}

function sortObject(value) {
  return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)));
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
