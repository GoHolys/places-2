#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const FRONTEND_SOURCE_DIRS = ["mobile/src", "admin/src"];
const TYPESCRIPT_EXTENSIONS = new Set([".ts", ".tsx"]);
const IGNORED_DIRS = new Set([
  ".expo",
  ".git",
  ".turbo",
  ".vite",
  "build",
  "coverage",
  "dist",
  "node_modules"
]);

if (isMainModule(import.meta.url)) {
  const errors = validateZodStrictSchemas({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`zod_schema_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("zod_strict_schemas_ok");
}

export function validateZodStrictSchemas({ root }) {
  const errors = [];
  for (const relDir of FRONTEND_SOURCE_DIRS) {
    const directory = resolve(root, relDir);
    if (!existsSync(directory)) {
      errors.push(`${relDir}/ is required.`);
      continue;
    }
    for (const filePath of listTypeScriptSourceFiles(directory)) {
      const relPath = normalizePath(relative(root, filePath));
      errors.push(...validateZodStrictSchemasText({
        relPath,
        text: readFileSync(filePath, "utf8")
      }));
    }
  }
  return errors;
}

export function validateZodStrictSchemasText({ relPath, text }) {
  const errors = [];
  let cursor = 0;
  while (cursor < text.length) {
    const index = text.indexOf("z.object(", cursor);
    if (index < 0) {
      break;
    }
    const closingIndex = findMatchingParen(text, index + "z.object".length);
    if (closingIndex < 0) {
      errors.push(`${relPath}:${lineNumberAt(text, index)} has an unterminated z.object schema.`);
      cursor = index + "z.object(".length;
      continue;
    }
    if (!schemaChainIncludesStrict(text, closingIndex + 1)) {
      errors.push(`${relPath}:${lineNumberAt(text, index)} z.object schemas must use .strict().`);
    }
    cursor = closingIndex + 1;
  }
  return errors;
}

export function schemaChainIncludesStrict(text, startIndex) {
  let index = skipWhitespace(text, startIndex);
  while (index < text.length) {
    if (text.startsWith(".strict", index)) {
      return true;
    }
    if (text[index] !== ".") {
      return false;
    }
    const method = readMethodCall(text, index);
    if (!method) {
      return false;
    }
    index = skipWhitespace(text, method.endIndex);
  }
  return false;
}

function readMethodCall(text, startIndex) {
  const nameMatch = text.slice(startIndex).match(/^\.([A-Za-z_$][A-Za-z0-9_$]*)/);
  if (!nameMatch) {
    return null;
  }
  let index = startIndex + nameMatch[0].length;
  index = skipWhitespace(text, index);
  if (text[index] !== "(") {
    return { endIndex: index };
  }
  const closingIndex = findMatchingParen(text, index);
  return closingIndex < 0 ? null : { endIndex: closingIndex + 1 };
}

function findMatchingParen(text, openingIndex) {
  if (text[openingIndex] !== "(") {
    return -1;
  }
  let depth = 0;
  for (let index = openingIndex; index < text.length; index += 1) {
    const character = text[index];
    if (character === "'" || character === '"' || character === "`") {
      index = skipStringLiteral(text, index, character);
      continue;
    }
    if (character === "/" && text[index + 1] === "/") {
      index = skipLineComment(text, index);
      continue;
    }
    if (character === "/" && text[index + 1] === "*") {
      index = skipBlockComment(text, index);
      continue;
    }
    if (character === "(") {
      depth += 1;
      continue;
    }
    if (character === ")") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return -1;
}

function skipStringLiteral(text, startIndex, quote) {
  for (let index = startIndex + 1; index < text.length; index += 1) {
    if (text[index] === "\\") {
      index += 1;
      continue;
    }
    if (text[index] === quote) {
      return index;
    }
  }
  return text.length - 1;
}

function skipLineComment(text, startIndex) {
  const nextLine = text.indexOf("\n", startIndex + 2);
  return nextLine < 0 ? text.length - 1 : nextLine;
}

function skipBlockComment(text, startIndex) {
  const end = text.indexOf("*/", startIndex + 2);
  return end < 0 ? text.length - 1 : end + 1;
}

function skipWhitespace(text, index) {
  while (index < text.length && /\s/.test(text[index])) {
    index += 1;
  }
  return index;
}

function lineNumberAt(text, index) {
  return text.slice(0, index).split(/\r?\n/).length;
}

function listTypeScriptSourceFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory)) {
    if (IGNORED_DIRS.has(entry)) {
      continue;
    }
    const path = join(directory, entry);
    const stats = statSync(path);
    if (stats.isDirectory()) {
      files.push(...listTypeScriptSourceFiles(path));
      continue;
    }
    if (!stats.isFile() || !TYPESCRIPT_EXTENSIONS.has(extname(path))) {
      continue;
    }
    if (isIgnoredSourceFile(path)) {
      continue;
    }
    files.push(path);
  }
  return files;
}

function isIgnoredSourceFile(path) {
  return (
    /\.test\.(?:ts|tsx)$/.test(path) ||
    /\.d\.ts$/.test(path) ||
    normalizePath(path).endsWith("/test/setup.ts")
  );
}

function normalizePath(path) {
  return path.replace(/\\/g, "/");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
