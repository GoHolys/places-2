#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const errors = validateBackendMigrationSchema({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`backend_migration_schema_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("backend_migration_schema_ok");
}

export function validateBackendMigrationSchema({ root }) {
  const modelsPath = resolve(root, "backend", "app", "models.py");
  const migrationsPath = resolve(root, "backend", "migrations", "versions");
  const errors = [];

  if (!existsSync(modelsPath)) {
    errors.push("backend/app/models.py is required.");
    return errors;
  }
  if (!existsSync(migrationsPath)) {
    errors.push("backend/migrations/versions is required.");
    return errors;
  }

  const modelText = readFileSync(modelsPath, "utf8");
  const migrationFiles = readdirSync(migrationsPath)
    .filter((fileName) => fileName.endsWith(".py"))
    .sort();

  if (migrationFiles.length === 0) {
    errors.push("backend/migrations/versions must include at least one Alembic revision.");
    return errors;
  }

  const migrationText = migrationFiles
    .map((fileName) => readFileSync(join(migrationsPath, fileName), "utf8"))
    .join("\n");
  const migrationEntries = migrationFiles.map((fileName) => ({
    fileName,
    text: readFileSync(join(migrationsPath, fileName), "utf8")
  }));

  errors.push(...validateMigrationRevisionGraph(migrationEntries));
  errors.push(...validateMigrationLifecycle(migrationEntries));
  errors.push(
    ...missingNames(
      "table",
      extractModelTableNames(modelText),
      extractMigrationTableNames(migrationText)
    )
  );
  const modelColumnsByTable = extractModelColumnsByTable(modelText);
  const migrationColumnsByTable = extractMigrationColumnsByTable(migrationText);
  errors.push(...missingColumns(modelColumnsByTable, migrationColumnsByTable));
  errors.push(
    ...foreignKeyDrift(
      extractModelForeignKeysByColumn(modelText),
      extractMigrationForeignKeysByColumn(migrationText),
      migrationColumnsByTable
    )
  );
  errors.push(
    ...missingNames(
      "database constraint",
      extractModelConstraintNames(modelText),
      extractMigrationConstraintNames(migrationText)
    )
  );
  errors.push(
    ...missingNames(
      "database index",
      extractModelIndexNames(modelText),
      extractMigrationIndexNames(migrationText)
    )
  );

  if (modelText.includes("Geography(") && !/create extension if not exists postgis/i.test(migrationText)) {
    errors.push("Alembic migrations must create the postgis extension used by Geography columns.");
  }

  return errors;
}

export function extractModelTableNames(text) {
  return sortedMatches(text, /__tablename__\s*=\s*["']([^"']+)["']/g);
}

export function extractMigrationTableNames(text) {
  return sortedMatches(text, /op\.create_table\(\s*["']([^"']+)["']/g);
}

export function validateMigrationRevisionGraph(entries) {
  const errors = [];
  const revisions = entries.map(({ fileName, text }) => parseMigrationRevision({ fileName, text }));
  const revisionIds = revisions.map((revision) => revision.revision).filter(Boolean);
  const revisionIdSet = new Set(revisionIds);

  for (const revision of revisions) {
    if (!revision.revision) {
      errors.push(`${revision.fileName} must declare a revision id.`);
    }
    if (!revision.hasDownRevision) {
      errors.push(`${revision.fileName} must declare down_revision.`);
    }
  }

  const duplicateRevisionIds = revisionIds.filter(
    (revision, index) => revisionIds.indexOf(revision) !== index
  );
  for (const revision of uniqueSorted(duplicateRevisionIds)) {
    errors.push(`Alembic revision id ${revision} must be unique.`);
  }

  for (const revision of revisions) {
    for (const parent of revision.downRevisions) {
      if (!revisionIdSet.has(parent)) {
        errors.push(
          `${revision.fileName} down_revision ${parent} must reference a committed Alembic revision.`
        );
      }
    }
  }

  const referencedParents = new Set(revisions.flatMap((revision) => revision.downRevisions));
  const heads = uniqueSorted(revisionIds.filter((revision) => !referencedParents.has(revision)));
  if (heads.length === 0) {
    errors.push("Alembic migrations must define at least one migration head.");
  } else if (heads.length > 1) {
    errors.push(`Alembic migrations must have a single head; found ${heads.join(", ")}.`);
  }

  return errors;
}

export function parseMigrationRevision({ fileName, text }) {
  const revision = text.match(/^revision(?:\s*:\s*[^=]+)?\s*=\s*["']([^"']+)["']/m)?.[1] ?? null;
  const downRevisionMatch = text.match(/^down_revision(?:\s*:\s*[^=]+)?\s*=\s*([^\n#]+)/m);
  return {
    fileName,
    revision,
    hasDownRevision: Boolean(downRevisionMatch),
    downRevisions: downRevisionMatch ? parseDownRevisionValue(downRevisionMatch[1]) : []
  };
}

export function parseDownRevisionValue(value) {
  const normalized = value.trim().replace(/,\s*$/, "");
  if (normalized === "None") {
    return [];
  }
  return uniqueSorted([...normalized.matchAll(/["']([^"']+)["']/g)].map((match) => match[1]));
}

export function validateMigrationLifecycle(entries) {
  const errors = [];

  for (const { fileName, text } of entries) {
    const upgradeBody = extractTopLevelFunctionBody(text, "upgrade");
    const downgradeBody = extractTopLevelFunctionBody(text, "downgrade");
    if (upgradeBody === null) {
      errors.push(`${fileName} must define upgrade().`);
    }
    if (downgradeBody === null) {
      errors.push(`${fileName} must define downgrade().`);
      continue;
    }
    if (isEmptyMigrationBody(downgradeBody)) {
      errors.push(`${fileName} downgrade() must not be empty or pass-only.`);
      continue;
    }
    if (/raise\s+(?:NotImplementedError|RuntimeError)\b/.test(downgradeBody)) {
      errors.push(`${fileName} downgrade() must not raise instead of reverting migration steps.`);
    }

    const createdTables = sortedMatches(text, /op\.create_table\(\s*["']([^"']+)["']/g);
    const droppedTables = sortedMatches(downgradeBody, /op\.drop_table\(\s*["']([^"']+)["']/g);
    for (const tableName of createdTables) {
      if (!droppedTables.includes(tableName)) {
        errors.push(`${fileName} downgrade() must drop table ${tableName} created by upgrade().`);
      }
    }

    const createdIndexes = sortedMatches(text, /op\.create_index\(\s*["']([^"']+)["']/g);
    const droppedIndexes = sortedMatches(downgradeBody, /op\.drop_index\(\s*["']([^"']+)["']/g);
    for (const indexName of createdIndexes) {
      if (!droppedIndexes.includes(indexName)) {
        errors.push(`${fileName} downgrade() must drop index ${indexName} created by upgrade().`);
      }
    }
  }

  return errors;
}

export function extractModelColumnsByTable(text) {
  const tables = new Map();

  for (const block of extractPythonClassBlocks(text)) {
    const tableName = block.match(/__tablename__\s*=\s*["']([^"']+)["']/)?.[1];
    if (!tableName) {
      continue;
    }

    const columns = [];
    const columnPattern = /^\s{4}([A-Za-z_]\w*)\s*:[^=\n]+=\s*mapped_column\(/gm;
    for (const match of block.matchAll(columnPattern)) {
      const callStart = block.indexOf("mapped_column(", match.index);
      const callText = extractCallText(block, callStart);
      if (!callText) {
        continue;
      }
      columns.push(explicitMappedColumnName(callText) ?? match[1]);
    }
    tables.set(tableName, uniqueSorted(columns));
  }

  return tables;
}

export function extractMigrationColumnsByTable(text) {
  const tables = new Map();

  for (const block of extractCallBlocks(text, "op.create_table")) {
    const tableName = block.match(/op\.create_table\(\s*["']([^"']+)["']/)?.[1];
    if (!tableName) {
      continue;
    }
    tables.set(tableName, sortedMatches(block, /sa\.Column\(\s*["']([^"']+)["']/g));
  }

  return tables;
}

export function extractModelForeignKeysByColumn(text) {
  const foreignKeys = new Map();

  for (const block of extractPythonClassBlocks(text)) {
    const tableName = block.match(/__tablename__\s*=\s*["']([^"']+)["']/)?.[1];
    if (!tableName) {
      continue;
    }

    const columnPattern = /^\s{4}([A-Za-z_]\w*)\s*:[^=\n]+=\s*mapped_column\(/gm;
    for (const match of block.matchAll(columnPattern)) {
      const callStart = block.indexOf("mapped_column(", match.index);
      const callText = extractCallText(block, callStart);
      if (!callText) {
        continue;
      }
      const targets = sortedMatches(callText, /ForeignKey\(\s*["']([^"']+)["']/g);
      if (targets.length > 0) {
        const columnName = explicitMappedColumnName(callText) ?? match[1];
        foreignKeys.set(columnKey(tableName, columnName), targets);
      }
    }
  }

  return foreignKeys;
}

export function extractMigrationForeignKeysByColumn(text) {
  const foreignKeys = new Map();

  for (const tableBlock of extractCallBlocks(text, "op.create_table")) {
    const tableName = tableBlock.match(/op\.create_table\(\s*["']([^"']+)["']/)?.[1];
    if (!tableName) {
      continue;
    }
    for (const columnBlock of extractCallBlocks(tableBlock, "sa.Column")) {
      const columnName = columnBlock.match(/sa\.Column\(\s*["']([^"']+)["']/)?.[1];
      if (!columnName) {
        continue;
      }
      const targets = sortedMatches(columnBlock, /sa\.ForeignKey\(\s*["']([^"']+)["']/g);
      if (targets.length > 0) {
        foreignKeys.set(columnKey(tableName, columnName), targets);
      }
    }
  }

  return foreignKeys;
}

export function extractModelConstraintNames(text) {
  return sortedMatches(text, /(?:CheckConstraint|UniqueConstraint)\([\s\S]*?name\s*=\s*["']([^"']+)["']/g);
}

export function extractMigrationConstraintNames(text) {
  return sortedMatches(text, /sa\.(?:CheckConstraint|UniqueConstraint)\([\s\S]*?name\s*=\s*["']([^"']+)["']/g);
}

export function extractModelIndexNames(text) {
  return sortedMatches(text, /Index\(\s*["']([^"']+)["']/g);
}

export function extractMigrationIndexNames(text) {
  return sortedMatches(text, /op\.create_index\(\s*["']([^"']+)["']/g);
}

function missingNames(label, modelNames, migrationNames) {
  const migrationNameSet = new Set(migrationNames);
  return modelNames
    .filter((name) => !migrationNameSet.has(name))
    .map((name) => `Alembic migrations must include ${label} ${name} from backend/app/models.py.`);
}

function missingColumns(modelColumnsByTable, migrationColumnsByTable) {
  const errors = [];

  for (const [tableName, modelColumns] of modelColumnsByTable) {
    const migrationColumns = migrationColumnsByTable.get(tableName);
    if (!migrationColumns) {
      continue;
    }
    const migrationColumnSet = new Set(migrationColumns);
    for (const columnName of modelColumns) {
      if (!migrationColumnSet.has(columnName)) {
        errors.push(
          `Alembic migrations must include column ${tableName}.${columnName} from backend/app/models.py.`
        );
      }
    }
  }

  return errors;
}

function foreignKeyDrift(modelForeignKeys, migrationForeignKeys, migrationColumnsByTable) {
  const errors = [];

  for (const [key, modelTargets] of modelForeignKeys) {
    if (!migrationHasColumn(migrationColumnsByTable, key)) {
      continue;
    }
    const migrationTargets = migrationForeignKeys.get(key) ?? [];
    for (const target of modelTargets) {
      if (!migrationTargets.includes(target)) {
        errors.push(
          `Alembic migrations must include foreign key ${key} -> ${target} from backend/app/models.py.`
        );
      }
    }
  }

  for (const [key, migrationTargets] of migrationForeignKeys) {
    const modelTargets = modelForeignKeys.get(key) ?? [];
    for (const target of migrationTargets) {
      if (!modelTargets.includes(target)) {
        errors.push(
          `Alembic migrations define foreign key ${key} -> ${target} that is not mapped in backend/app/models.py.`
        );
      }
    }
  }

  return errors;
}

function migrationHasColumn(migrationColumnsByTable, key) {
  const [tableName, columnName] = key.split(".");
  return migrationColumnsByTable.get(tableName)?.includes(columnName) ?? false;
}

function columnKey(tableName, columnName) {
  return `${tableName}.${columnName}`;
}

function extractTopLevelFunctionBody(text, functionName) {
  const starts = [...text.matchAll(/^def\s+([A-Za-z_]\w*)\s*\([^)]*\)\s*(?:->\s*[^:]+)?\s*:/gm)];
  for (let index = 0; index < starts.length; index += 1) {
    const match = starts[index];
    if (match[1] !== functionName) {
      continue;
    }
    const bodyStart = match.index + match[0].length;
    const bodyEnd = starts[index + 1]?.index ?? text.length;
    return text.slice(bodyStart, bodyEnd);
  }
  return null;
}

function isEmptyMigrationBody(body) {
  const meaningfulLines = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
  return meaningfulLines.length === 0 || meaningfulLines.every((line) => line === "pass");
}

function extractPythonClassBlocks(text) {
  const starts = [...text.matchAll(/^class\s+[A-Za-z_]\w*\([^)]*\):/gm)].map(
    (match) => match.index
  );
  return starts.map((start, index) => text.slice(start, starts[index + 1] ?? text.length));
}

function extractCallBlocks(text, callee) {
  const blocks = [];
  const pattern = new RegExp(`${escapeRegExp(callee)}\\(`, "g");
  for (const match of text.matchAll(pattern)) {
    const callText = extractCallText(text, match.index);
    if (callText) {
      blocks.push(callText);
    }
  }
  return blocks;
}

function extractCallText(text, callStart) {
  if (callStart < 0) {
    return null;
  }
  const openParen = text.indexOf("(", callStart);
  if (openParen < 0) {
    return null;
  }
  const closeParen = findBalancedParenEnd(text, openParen);
  if (closeParen < 0) {
    return null;
  }
  return text.slice(callStart, closeParen + 1);
}

function findBalancedParenEnd(text, openParen) {
  let depth = 0;
  let quote = null;
  let escaped = false;

  for (let index = openParen; index < text.length; index += 1) {
    const char = text[index];

    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === "(") {
      depth += 1;
      continue;
    }
    if (char === ")") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }

  return -1;
}

function explicitMappedColumnName(callText) {
  const inner = callText.slice(callText.indexOf("(") + 1, -1).trimStart();
  return inner.match(/^["']([^"']+)["']\s*(?:,|$)/)?.[1] ?? null;
}

function sortedMatches(text, pattern) {
  return uniqueSorted([...text.matchAll(pattern)].map((match) => match[1]));
}

function uniqueSorted(values) {
  return [...new Set(values)].sort();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
