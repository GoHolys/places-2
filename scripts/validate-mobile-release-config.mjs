import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const root = process.cwd();
  const appConfig = readJson(resolve(root, "mobile", "app.json")).expo;
  const easConfig = readJson(resolve(root, "mobile", "eas.json"));
  const errors = validateMobileReleaseConfig({ appConfig, easConfig });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`release_config_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("mobile_release_config_ok");
}

export function validateMobileReleaseConfig({ appConfig, easConfig }) {
  const errors = [];
  const updatesUrl = appConfig?.updates?.url;
  const projectId = appConfig?.extra?.eas?.projectId;
  const updateProjectId = projectIdFromExpoUpdatesUrl(updatesUrl);
  const iosBundleIdentifier = appConfig?.ios?.bundleIdentifier;
  const androidPackage = appConfig?.android?.package;

  if (!validHttpsUrl(updatesUrl)) {
    errors.push("mobile/app.json must set expo.updates.url to the HTTPS EAS Update URL.");
  } else if (!updateProjectId) {
    errors.push("mobile/app.json expo.updates.url must use the EAS Update URL format.");
  }

  if (!validUuid(projectId)) {
    errors.push("mobile/app.json must set expo.extra.eas.projectId to the real EAS project UUID.");
  } else if (updateProjectId && updateProjectId.toLowerCase() !== projectId.toLowerCase()) {
    errors.push("expo.updates.url project UUID must match expo.extra.eas.projectId.");
  }

  if (!validRuntimeVersion(appConfig?.runtimeVersion)) {
    errors.push("mobile/app.json must keep an explicit runtimeVersion policy or value.");
  }

  if (!validNativeIdentifier(iosBundleIdentifier)) {
    errors.push("mobile/app.json must set expo.ios.bundleIdentifier to a real bundle ID.");
  }

  if (!validNativeIdentifier(androidPackage)) {
    errors.push("mobile/app.json must set expo.android.package to a real application ID.");
  }

  const previewChannel = easConfig?.build?.preview?.channel;
  const productionChannel = easConfig?.build?.production?.channel;

  if (!validCliVersion(easConfig?.cli?.version)) {
    errors.push("mobile/eas.json cli.version must require EAS CLI 14.0.0 or newer.");
  }

  if (easConfig?.cli?.appVersionSource !== "remote") {
    errors.push("mobile/eas.json cli.appVersionSource must be remote.");
  }

  if (easConfig?.build?.development?.developmentClient !== true) {
    errors.push("mobile/eas.json build.development.developmentClient must be true.");
  }

  if (easConfig?.build?.development?.distribution !== "internal") {
    errors.push("mobile/eas.json build.development.distribution must be internal.");
  }

  if (easConfig?.build?.preview?.distribution !== "internal") {
    errors.push("mobile/eas.json build.preview.distribution must be internal.");
  }

  if (!validChannel(previewChannel)) {
    errors.push("mobile/eas.json build.preview.channel must be a non-placeholder channel name.");
  }
  if (!validChannel(productionChannel)) {
    errors.push("mobile/eas.json build.production.channel must be a non-placeholder channel name.");
  }
  if (
    typeof previewChannel === "string" &&
    typeof productionChannel === "string" &&
    previewChannel === productionChannel
  ) {
    errors.push("mobile/eas.json preview and production build channels must be distinct.");
  }

  if (easConfig?.build?.production?.autoIncrement !== true) {
    errors.push("mobile/eas.json build.production.autoIncrement must be true.");
  }

  if (!easConfig?.submit || typeof easConfig.submit.production !== "object" || easConfig.submit.production === null) {
    errors.push("mobile/eas.json submit.production must be configured.");
  }

  return errors;
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function validHttpsUrl(value) {
  if (typeof value !== "string") {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.username === "" && url.password === "";
  } catch {
    return false;
  }
}

export function projectIdFromExpoUpdatesUrl(value) {
  if (!validHttpsUrl(value)) {
    return null;
  }
  const url = new URL(value);
  if (url.hostname !== "u.expo.dev" || url.search || url.hash) {
    return null;
  }
  const pathParts = url.pathname.split("/").filter(Boolean);
  if (pathParts.length !== 1) {
    return null;
  }
  const [projectId] = pathParts;
  return validUuid(projectId) ? projectId : null;
}

function validUuid(value) {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) &&
    value.toLowerCase() !== "00000000-0000-0000-0000-000000000000"
  );
}

function validRuntimeVersion(value) {
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  return value?.policy === "fingerprint";
}

function validCliVersion(value) {
  if (typeof value !== "string") {
    return false;
  }
  const match = value.trim().match(/^>=\s*(\d+)\.(\d+)\.(\d+)$/);
  return match !== null && Number(match[1]) >= 14;
}

function validNativeIdentifier(value) {
  return (
    typeof value === "string" &&
    /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,}$/i.test(value) &&
    !/(^|\.)example(\.|$)/i.test(value) &&
    !/(^|\.)placeholder(\.|$)/i.test(value)
  );
}

function validChannel(value) {
  return (
    typeof value === "string" &&
    /^[a-z0-9][a-z0-9._-]{1,62}$/i.test(value) &&
    !["placeholder", "example"].includes(value.toLowerCase())
  );
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
