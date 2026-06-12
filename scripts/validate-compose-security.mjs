#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REQUIRED_APP_SERVICES = ["migrate", "backend", "worker", "scheduler", "admin"];
const PYTHON_APP_SERVICES = ["migrate", "backend", "worker", "scheduler"];
const ADMIN_TMPFS_PATHS = ["/tmp", "/var/cache/nginx", "/var/run", "/var/log/nginx"];
const MAX_APP_PIDS_LIMIT = 256;

if (isMainModule(import.meta.url)) {
  const errors = validateComposeSecurity({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`compose_security_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("compose_security_ok");
}

export function validateComposeSecurity({ root }) {
  const composePath = resolve(root, "docker-compose.yml");
  if (!existsSync(composePath)) {
    return ["docker-compose.yml is required."];
  }

  return validateComposeSecurityText(readFileSync(composePath, "utf8"));
}

export function validateComposeSecurityText(text, requiredServices = REQUIRED_APP_SERVICES) {
  const errors = [];
  const appSecurityBlock = extractTopLevelBlock(text, "x-app-security");
  const appSecurityHasNoNewPrivileges =
    appSecurityBlock !== null && hasListItem(appSecurityBlock, "security_opt", "no-new-privileges:true");
  const appSecurityDropsAll =
    appSecurityBlock !== null && hasListItem(appSecurityBlock, "cap_drop", "ALL");
  const appSecurityIsReadOnly =
    appSecurityBlock !== null && hasScalarValue(appSecurityBlock, "read_only", "true");
  const appSecurityUsesInit =
    appSecurityBlock !== null && hasScalarValue(appSecurityBlock, "init", "true");
  const appSecurityHasBoundedPids =
    appSecurityBlock !== null && hasBoundedPositiveIntegerScalar(appSecurityBlock, "pids_limit", MAX_APP_PIDS_LIMIT);

  if (appSecurityBlock === null) {
    errors.push("docker-compose.yml must define the x-app-security anchor.");
  } else {
    if (!appSecurityUsesInit) {
      errors.push("docker-compose.yml x-app-security must set init: true.");
    }
    if (!appSecurityHasBoundedPids) {
      errors.push(
        `docker-compose.yml x-app-security must set pids_limit to a positive integer at or below ${MAX_APP_PIDS_LIMIT}.`
      );
    }
    if (!appSecurityIsReadOnly) {
      errors.push("docker-compose.yml x-app-security must set read_only: true.");
    }
    if (!appSecurityHasNoNewPrivileges) {
      errors.push("docker-compose.yml x-app-security must set security_opt no-new-privileges:true.");
    }
    if (!appSecurityDropsAll) {
      errors.push("docker-compose.yml x-app-security must drop Linux capabilities with cap_drop ALL.");
    }
  }

  const servicesBlock = extractTopLevelBlock(text, "services");
  if (servicesBlock === null) {
    errors.push("docker-compose.yml must define services.");
    return errors;
  }

  for (const service of requiredServices) {
    const serviceBlock = extractServiceBlock(servicesBlock, service);
    if (serviceBlock === null) {
      errors.push(`docker-compose.yml services.${service} must be defined.`);
      continue;
    }

    const usesSharedAnchor = /^\s*<<:\s*\*app-security\s*$/m.test(serviceBlock);
    const hasNoNewPrivileges =
      hasListItem(serviceBlock, "security_opt", "no-new-privileges:true") ||
      (usesSharedAnchor && appSecurityHasNoNewPrivileges);
    const dropsAll = hasListItem(serviceBlock, "cap_drop", "ALL") || (usesSharedAnchor && appSecurityDropsAll);
    const isReadOnly = hasScalarValue(serviceBlock, "read_only", "true") || (usesSharedAnchor && appSecurityIsReadOnly);
    const usesInit = hasScalarValue(serviceBlock, "init", "true") || (usesSharedAnchor && appSecurityUsesInit);
    const hasBoundedPids =
      hasBoundedPositiveIntegerScalar(serviceBlock, "pids_limit", MAX_APP_PIDS_LIMIT) ||
      (usesSharedAnchor && appSecurityHasBoundedPids);

    if (!usesInit) {
      errors.push(`docker-compose.yml services.${service} must set init: true.`);
    }
    if (!hasBoundedPids) {
      errors.push(
        `docker-compose.yml services.${service} must set pids_limit to a positive integer at or below ${MAX_APP_PIDS_LIMIT}.`
      );
    }
    if (!isReadOnly) {
      errors.push(`docker-compose.yml services.${service} must set read_only: true.`);
    }
    if (!hasNoNewPrivileges) {
      errors.push(
        `docker-compose.yml services.${service} must set security_opt no-new-privileges:true.`
      );
    }
    if (!dropsAll) {
      errors.push(`docker-compose.yml services.${service} must drop Linux capabilities with cap_drop ALL.`);
    }

    const requiredTmpfsPaths = PYTHON_APP_SERVICES.includes(service) ? ["/tmp"] : ADMIN_TMPFS_PATHS;
    for (const path of requiredTmpfsPaths) {
      if (!hasListPath(serviceBlock, "tmpfs", path)) {
        errors.push(`docker-compose.yml services.${service} must mount ${path} as tmpfs.`);
      }
    }
  }

  return errors;
}

export function extractTopLevelBlock(text, key) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.match(new RegExp(`^${escapeRegExp(key)}:\\s*(?:&[\\w-]+)?\\s*$`)));
  if (start < 0) {
    return null;
  }

  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^\S/.test(lines[index])) {
      end = index;
      break;
    }
  }

  return lines.slice(start, end).join("\n");
}

export function extractServiceBlock(servicesBlock, service) {
  const lines = servicesBlock.split(/\r?\n/);
  const serviceHeader = new RegExp(`^  ${escapeRegExp(service)}:\\s*(?:#.*)?$`);
  const start = lines.findIndex((line) => serviceHeader.test(line));
  if (start < 0) {
    return null;
  }

  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^  [A-Za-z0-9_-]+:\s*(?:#.*)?$/.test(lines[index])) {
      end = index;
      break;
    }
  }

  return lines.slice(start, end).join("\n");
}

export function hasScalarValue(block, key, expectedValue) {
  const pattern = new RegExp(`^\\s*${escapeRegExp(key)}:\\s*(.+?)\\s*(?:#.*)?$`, "m");
  const match = block.match(pattern);
  return match ? normalizeYamlScalar(match[1]) === expectedValue : false;
}

export function hasBoundedPositiveIntegerScalar(block, key, maxValue) {
  const pattern = new RegExp(`^\\s*${escapeRegExp(key)}:\\s*(.+?)\\s*(?:#.*)?$`, "m");
  const match = block.match(pattern);
  if (!match) {
    return false;
  }

  const value = normalizeYamlScalar(match[1]);
  if (!/^\d+$/.test(value)) {
    return false;
  }

  const parsed = Number.parseInt(value, 10);
  return parsed > 0 && parsed <= maxValue;
}

export function hasListItem(block, key, expectedValue) {
  const lines = block.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(new RegExp(`^(\\s*)${escapeRegExp(key)}:\\s*(?:#.*)?$`));
    if (!match) {
      continue;
    }

    const parentIndent = match[1].length;
    for (let itemIndex = index + 1; itemIndex < lines.length; itemIndex += 1) {
      const line = lines[itemIndex];
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) {
        continue;
      }

      const itemIndent = line.match(/^\s*/)[0].length;
      if (itemIndent <= parentIndent) {
        break;
      }

      const item = trimmed.match(/^-\s*(.+?)\s*(?:#.*)?$/);
      if (item && normalizeYamlScalar(item[1]) === expectedValue) {
        return true;
      }
    }
  }

  return false;
}

export function hasListPath(block, key, expectedPath) {
  const lines = block.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(new RegExp(`^(\\s*)${escapeRegExp(key)}:\\s*(?:#.*)?$`));
    if (!match) {
      continue;
    }

    const parentIndent = match[1].length;
    for (let itemIndex = index + 1; itemIndex < lines.length; itemIndex += 1) {
      const line = lines[itemIndex];
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) {
        continue;
      }

      const itemIndent = line.match(/^\s*/)[0].length;
      if (itemIndent <= parentIndent) {
        break;
      }

      const item = trimmed.match(/^-\s*(.+?)\s*(?:#.*)?$/);
      if (item && yamlMountPath(item[1]) === expectedPath) {
        return true;
      }
    }
  }

  return false;
}

function yamlMountPath(value) {
  const scalar = normalizeYamlScalar(value);
  const separatorIndex = scalar.indexOf(":");
  return separatorIndex >= 0 ? scalar.slice(0, separatorIndex) : scalar;
}

function normalizeYamlScalar(value) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
