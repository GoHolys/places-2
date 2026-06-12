#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const errors = validateStaticArchitecture({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`static_architecture_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("static_architecture_ok");
}

export function validateStaticArchitecture({ root }) {
  const errors = [];
  const productionCodeRoots = [
    resolve(root, "backend", "app"),
    resolve(root, "mobile", "src"),
    resolve(root, "admin", "src"),
  ];
  const frontendRoots = [resolve(root, "mobile", "src"), resolve(root, "admin", "src")];

  for (const directory of productionCodeRoots) {
    if (!existsSync(directory)) {
      errors.push(`${displayPath(root, directory)} is required for static architecture checks.`);
      continue;
    }
    for (const filePath of walk(directory)) {
      if (isTestFile(filePath)) {
        continue;
      }
      const text = readFileSync(filePath, "utf8");
      const relPath = displayPath(root, filePath);
      checkNoBroadSuppressionComments(errors, relPath, text);
      checkNoDebugOutput(errors, root, filePath, relPath, text);
      checkNoRawExceptionLog(errors, relPath, text);
      checkNoPlaceholderMarkers(errors, relPath, text);
      checkNoFakeProductionProviders(errors, relPath, text);
      if (isPythonRouterFile(filePath)) {
        checkNoRouterDatabaseCommit(errors, relPath, text);
        checkNoRouterRepositoryAccess(errors, relPath, text);
        checkNoRouterServiceRepositoryAccess(errors, relPath, text);
      }
    }
  }

  for (const directory of frontendRoots) {
    if (!existsSync(directory)) {
      continue;
    }
    for (const filePath of walk(directory)) {
      if (!isTypeScriptSource(filePath) || isDeclarationFile(filePath)) {
        continue;
      }
      if (isTestFile(filePath)) {
        const text = readFileSync(filePath, "utf8");
        const relPath = displayPath(root, filePath);
        checkFrontendApiClientTestJsonFixtures(errors, root, filePath, relPath, text);
        continue;
      }
      const text = readFileSync(filePath, "utf8");
      const relPath = displayPath(root, filePath);
      checkNoProductionAny(errors, relPath, text);
      checkNoClassComponents(errors, relPath, text);
      checkNoUnexpectedDefaultExport(errors, root, filePath, relPath, text);
      checkThinExpoRouteFile(errors, root, filePath, relPath, text);
      checkNoDirectFrontendFetch(errors, root, filePath, relPath, text);
      checkNoDirectMobileLinkingOpenUrl(errors, root, filePath, relPath, text);
      checkNoDirectMobileNetInfoListener(errors, root, filePath, relPath, text);
      checkNoDirectMobileShare(errors, root, filePath, relPath, text);
      checkNoDirectAdminAuthExpiredBrowserSubscription(errors, root, filePath, relPath, text);
      checkNoRawFrontendErrorMessages(errors, root, filePath, relPath, text);
      checkFrontendApiClientResponseBounds(errors, root, filePath, relPath, text);
      checkFrontendApiErrorClassBounds(errors, root, filePath, relPath, text);
      checkFrontendApiClientRefreshFailureHandling(errors, root, filePath, relPath, text);
      checkAdminApiClientTokenStorageFailureHandling(errors, root, filePath, relPath, text);
      checkMobileSessionSecureStoreFailureHandling(errors, root, filePath, relPath, text);
      checkAdminShellLogoutReloadFailureHandling(errors, root, filePath, relPath, text);
      checkMobileNativeUrlHelper(errors, root, filePath, relPath, text);
      checkMobileNativeShareHelper(errors, root, filePath, relPath, text);
      checkNoDirectMobileLocalStorageAccess(errors, root, filePath, relPath, text);
      checkMobileLocalStorageHelperBounds(errors, root, filePath, relPath, text);
      checkMobileJsonCacheBounds(errors, root, filePath, relPath, text);
      checkNoDirectAdminTokenAccess(errors, root, filePath, relPath, text);
    }
  }

  return errors;
}

function checkNoPlaceholderMarkers(errors, relPath, text) {
  const patterns = [
    { regex: /\bTODO\b/i, label: "TODO marker" },
    { regex: /\bFIXME\b/i, label: "FIXME marker" },
    { regex: /not implemented/i, label: "not-implemented marker" },
  ];
  for (const { regex, label } of patterns) {
    if (regex.test(text)) {
      errors.push(`${relPath} contains a production ${label}.`);
    }
  }
}

function checkNoBroadSuppressionComments(errors, relPath, text) {
  const patterns = [
    { regex: /@ts-(?:ignore|expect-error|nocheck)\b/, label: "TypeScript suppression" },
    { regex: /eslint-disable(?:-next-line|-line)?\b/, label: "ESLint suppression" },
    { regex: /#\s*type:\s*ignore\b/, label: "Python type-ignore suppression" },
    { regex: /#\s*(?:pyright|mypy):\s*ignore\b/, label: "Python type-checker suppression" },
    { regex: /#\s*noqa(?!\s*:\s*[A-Z0-9]+(?:\s*,\s*[A-Z0-9]+)*)\b/i, label: "broad noqa suppression" },
  ];
  for (const { regex, label } of patterns) {
    if (regex.test(text)) {
      errors.push(`${relPath} contains a production ${label}; fix the issue or use a narrow tool-specific rule code.`);
    }
  }
}

function checkNoDebugOutput(errors, root, filePath, relPath, text) {
  if (isTypeScriptSource(filePath)) {
    if (/\bconsole\.(?:debug|error|info|log|trace|warn)\s*\(/.test(text)) {
      errors.push(`${relPath} uses production console output; route diagnostics through observability helpers.`);
    }
    if (/\bdebugger\s*;?/.test(text)) {
      errors.push(`${relPath} contains a production debugger statement.`);
    }
    return;
  }

  if (filePath !== resolve(root, "backend", "app", "cli.py") && /\bprint\s*\(/.test(text)) {
    errors.push(`${relPath} uses production print output; use structured logging instead.`);
  }
}

function checkNoRawExceptionLog(errors, relPath, text) {
  if (/\berror\s*=\s*str\(\s*exc\s*\)/.test(text)) {
    errors.push(
      `${relPath} logs raw exception text; use safe_log_error before structured logging.`
    );
  }
}

function checkNoFakeProductionProviders(errors, relPath, text) {
  const patterns = [
    /\b(Mock|Fake)(Provider|Repository|Service)\b/,
    /\b(mock|fake)[_-]?(provider|repository|service)\b/i,
  ];
  if (patterns.some((pattern) => pattern.test(text))) {
    errors.push(`${relPath} appears to define or reference a fake production dependency.`);
  }
}

function checkNoRouterDatabaseCommit(errors, relPath, text) {
  const patterns = [
    /\bsession\.commit\s*\(/,
    /\brepository\.session\.commit\s*\(/,
  ];
  if (patterns.some((pattern) => pattern.test(text))) {
    errors.push(
      `${relPath} commits database transactions in an HTTP router; move commits into services.`
    );
  }
}

function checkNoRouterRepositoryAccess(errors, relPath, text) {
  const lines = text.split(/\r?\n/);
  let currentTopLevelFunction = null;
  for (const line of lines) {
    const topLevelFunction = /^(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/.exec(line);
    if (topLevelFunction) {
      currentTopLevelFunction = topLevelFunction[1];
    } else if (/^\S/.test(line) && !line.startsWith("@")) {
      currentTopLevelFunction = null;
    }

    if (
      /\b[A-Za-z_][A-Za-z0-9_]*Repository\s*\(/.test(line) &&
      !currentTopLevelFunction?.endsWith("_service")
    ) {
      errors.push(
        `${relPath} constructs repositories outside a service dependency factory; delegate repository work to services.`
      );
      return;
    }
  }
}

function checkNoRouterServiceRepositoryAccess(errors, relPath, text) {
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(?:from|import)\s+/.test(line)) {
      continue;
    }
    if (/\b[A-Za-z_][A-Za-z0-9_]*\.repository\b/.test(line)) {
      errors.push(
        `${relPath} reaches through a service to its repository; expose service methods instead.`
      );
      return;
    }
  }
}

function checkNoProductionAny(errors, relPath, text) {
  const patterns = [
    { regex: /:\s*any\b/, label: "type annotation" },
    { regex: /\bas\s+any\b/, label: "type assertion" },
    { regex: /\bRecord<\s*string\s*,\s*any\s*>/, label: "Record value" },
    { regex: /\bArray<\s*any\s*>/, label: "Array value" },
    { regex: /\bPromise<\s*any\s*>/, label: "Promise value" },
    { regex: /\bany\[\]/, label: "array shorthand" },
    { regex: /<any>/, label: "angle-bracket assertion" },
  ];
  for (const { regex, label } of patterns) {
    if (regex.test(text)) {
      errors.push(`${relPath} uses production TypeScript any (${label}).`);
    }
  }
}

function checkNoClassComponents(errors, relPath, text) {
  const patterns = [
    /\bclass\s+[A-Z][A-Za-z0-9_]*\s+extends\s+React\.(?:Pure)?Component\b/,
    /\bclass\s+[A-Z][A-Za-z0-9_]*\s+extends\s+(?:Pure)?Component\b/,
  ];
  if (patterns.some((pattern) => pattern.test(text))) {
    errors.push(`${relPath} uses a production React class component.`);
  }
}

function checkNoUnexpectedDefaultExport(errors, root, filePath, relPath, text) {
  if (!/\bexport\s+default\b/.test(text)) {
    return;
  }
  if (isExpoRouteFile(root, filePath)) {
    return;
  }
  errors.push(`${relPath} uses a default export outside Expo route files.`);
}

function checkThinExpoRouteFile(errors, root, filePath, relPath, text) {
  if (!isExpoRouteFile(root, filePath) || isExpoLayoutFile(filePath)) {
    return;
  }

  const disallowedImportPatterns = [
    /from\s+["']@\/modules\/(?![^"']+\/screens\/)[^"']+["']/,
    /from\s+["']@\/shared\/(?:api|storage)\//,
  ];
  if (disallowedImportPatterns.some((pattern) => pattern.test(text))) {
    errors.push(`${relPath} imports business or data-access modules directly instead of composing screens.`);
  }

  const disallowedLogicPatterns = [
    /\buse(?:Effect|Memo|Callback|State|Reducer)\s*\(/,
    /\buse(?:Query|Mutation)\s*\(/,
    /\bfetch\s*\(/,
    /\bapiRequest\s*\(/,
    /\blocalStorage\./,
  ];
  if (disallowedLogicPatterns.some((pattern) => pattern.test(text))) {
    errors.push(`${relPath} contains route-level business logic instead of delegating to a screen.`);
  }
}

function checkNoDirectFrontendFetch(errors, root, filePath, relPath, text) {
  if (!/\bfetch\s*\(/.test(text) || isFrontendApiClientFile(root, filePath)) {
    return;
  }
  errors.push(`${relPath} calls fetch directly; use the shared API client boundary.`);
}

function checkFrontendApiClientTestJsonFixtures(errors, root, filePath, relPath, text) {
  if (!isFrontendApiClientTestFile(root, filePath)) {
    return;
  }
  if (/function\s+jsonResponse\s*\(/.test(text)) {
    if (
      /headers\s*:\s*\{\s*get\s*:\s*(?:jest|vi)\.fn\(\s*\(\s*\)\s*=>\s*null\s*\)\s*\}/.test(text) ||
      !/["']application\/json["']/.test(text) ||
      !/content-type/i.test(text)
    ) {
      errors.push(
        `${relPath} must set application/json Content-Type on mocked JSON API responses.`
      );
    }
    if (
      !/arrayBuffer\s*:\s*(?:jest|vi)\.fn\(\s*async\s*\(\)\s*=>\s*bytesFor\(await\s+text\(\)\)\s*\)/.test(text) ||
      !/function\s+bytesFor\(value:\s*string\)[\s\S]*new\s+TextEncoder\(\)\.encode\(value\)\.buffer\s+as\s+ArrayBuffer/.test(text)
    ) {
      errors.push(
        `${relPath} must back mocked JSON API responses with arrayBuffer bytes.`
      );
    }
  }
  if (
    isFrontendPrimaryApiClientTestFile(root, filePath) &&
    (!/AbortError/.test(text) ||
      !/Request timed out\./.test(text) ||
      !/request_timeout/.test(text) ||
      !/Network request failed\./.test(text) ||
      !/network_error/.test(text))
  ) {
    errors.push(
      `${relPath} must cover API timeout and network fetch failures.`
    );
  }
}

function checkNoDirectMobileLinkingOpenUrl(errors, root, filePath, relPath, text) {
  const mobileSrcRoot = resolve(root, "mobile", "src");
  if (
    !(filePath === mobileSrcRoot || filePath.startsWith(`${mobileSrcRoot}${sep}`)) ||
    filePath === resolve(root, "mobile", "src", "shared", "utils", "openNativeUrl.ts")
  ) {
    return;
  }
  if (/\bLinking\.openURL\s*\(/.test(text)) {
    errors.push(`${relPath} opens native URLs directly; use the shared openNativeUrl helper.`);
  }
}

function checkNoDirectMobileNetInfoListener(errors, root, filePath, relPath, text) {
  const mobileSrcRoot = resolve(root, "mobile", "src");
  if (
    !(filePath === mobileSrcRoot || filePath.startsWith(`${mobileSrcRoot}${sep}`)) ||
    filePath === resolve(root, "mobile", "src", "shared", "utils", "networkStatus.ts")
  ) {
    return;
  }
  if (/\bNetInfo\.addEventListener\s*\(/.test(text)) {
    errors.push(`${relPath} subscribes to NetInfo directly; use the shared networkStatus helper.`);
  }
}

function checkNoDirectMobileShare(errors, root, filePath, relPath, text) {
  const mobileSrcRoot = resolve(root, "mobile", "src");
  if (
    !(filePath === mobileSrcRoot || filePath.startsWith(`${mobileSrcRoot}${sep}`)) ||
    filePath === resolve(root, "mobile", "src", "shared", "utils", "shareNativeText.ts")
  ) {
    return;
  }
  if (/\bShare\.share\s*\(/.test(text)) {
    errors.push(`${relPath} shares native text directly; use the shared shareNativeText helper.`);
  }
}

function checkNoDirectAdminAuthExpiredBrowserSubscription(errors, root, filePath, relPath, text) {
  const adminSrcRoot = resolve(root, "admin", "src");
  if (
    !(filePath === adminSrcRoot || filePath.startsWith(`${adminSrcRoot}${sep}`)) ||
    filePath === resolve(root, "admin", "src", "api", "client.ts")
  ) {
    return;
  }
  if (/window\.(?:addEventListener|removeEventListener)\(\s*adminAuthExpiredEvent\b/.test(text)) {
    errors.push(`${relPath} subscribes to admin auth-expired browser events directly; use subscribeToAdminAuthExpired.`);
  }
}

function checkNoRawFrontendErrorMessages(errors, root, filePath, relPath, text) {
  if (isFrontendApiClientFile(root, filePath)) {
    return;
  }
  text.split(/\r?\n/).forEach((line, index) => {
    if (
      /\b(?:caught|error)\s+instanceof\s+Error\s*\?\s*(?:caught|error)\.message\b/.test(line) &&
      !/format(?:TextSnippet|AdminTextSnippet)\(/.test(line)
    ) {
      errors.push(
        `${relPath}:${index + 1} renders raw error messages; use the shared text snippet formatter before UI display.`
      );
    }
  });
}

function checkFrontendApiClientResponseBounds(errors, root, filePath, relPath, text) {
  if (!isFrontendApiClientFile(root, filePath)) {
    return;
  }

  const requiredPatterns = [
    [
      /const\s+MAX_JSON_RESPONSE_CHARS\s*=\s*1_000_000\b/,
      "must define the shared JSON response size cap."
    ],
    [
      /fetch\(url,\s*\{\s*\.\.\.init,\s*redirect:\s*["']manual["'],\s*signal:\s*controller\.signal\s*\}\)/,
      "must disable automatic redirects for API requests."
    ],
    [
      /async\s+function\s+fetchWithTimeout\(url:\s*string,\s*init:\s*RequestInit\)[\s\S]*try\s*\{[\s\S]*fetch\(url,\s*\{[\s\S]*signal:\s*controller\.signal[\s\S]*\}\)[\s\S]*\}\s*catch\s*\(\s*caught\s*\)\s*\{[\s\S]*isAbortError\(caught\)[\s\S]*new\s+(?:ApiClientError|ApiError)\(\s*["']Request timed out\.["'],\s*408,\s*["']request_timeout["']\)[\s\S]*new\s+(?:ApiClientError|ApiError)\(\s*["']Network request failed\.["'],\s*0,\s*["']network_error["']\)[\s\S]*function\s+isAbortError\(caught:\s*unknown\)[\s\S]*typeof\s+DOMException\s*===\s*["']function["'][\s\S]*caught\s+instanceof\s+DOMException[\s\S]*caught\.name\s*===\s*["']AbortError["'][\s\S]*caught\s+instanceof\s+Error[\s\S]*caught\.name\s*===\s*["']AbortError["']/,
      "must classify timeout and network API errors without assuming DOMException exists."
    ],
    [
      /parsed\.pathname\s*!==\s*["']\/["']\s*\|\|[\s\S]*throw\s+new\s+Error\(["']invalid["']\)/,
      "must reject path-prefixed API base URLs."
    ],
    [
      /function\s+isPublicHttpsUrl\(value:\s*URL\)[\s\S]*isPublicHostname\(value\.hostname\)[\s\S]*function\s+isPublicHostname\(hostname:\s*string\)[\s\S]*normalized\.endsWith\(["']\.localhost["']\)[\s\S]*isPrivateIpv4Address\(normalized\)[\s\S]*isPrivateIpv6Address\(normalized\)[\s\S]*isValidDnsHostname\(normalized\)[\s\S]*function\s+isIpv4Address\(hostname:\s*string\)[\s\S]*parsed\s*>=\s*0[\s\S]*parsed\s*<=\s*255[\s\S]*function\s+isPrivateIpv4Address\(hostname:\s*string\)[\s\S]*first\s*===\s*10[\s\S]*first\s*===\s*127[\s\S]*first\s*===\s*169[\s\S]*second\s*===\s*254[\s\S]*first\s*===\s*172[\s\S]*second\s*>=\s*16[\s\S]*first\s*===\s*192[\s\S]*second\s*===\s*168[\s\S]*function\s+isPrivateIpv6Address\(hostname:\s*string\)[\s\S]*::1[\s\S]*::ffff:[\s\S]*fc[\s\S]*fd[\s\S]*fe8[\s\S]*2001:db8:[\s\S]*function\s+isValidDnsHostname\(hostname:\s*string\)[\s\S]*hostname\.length\s*>\s*253[\s\S]*!hostname\.includes\(["']\.["']\)[\s\S]*labels\.every\(isValidDnsLabel\)[\s\S]*function\s+isValidDnsLabel\(label:\s*string\)[\s\S]*\^\[a-z0-9\]/,
      "must reject malformed DNS, localhost, and private IP API base URLs in release builds."
    ],
    [
      /if\s*\(hasOversizedJsonResponseLength\(response\.headers\)\)\s*\{[\s\S]*return\s+undefined[\s\S]*\}[\s\S]*const\s+bytes\s*=\s*await\s+response\.arrayBuffer\(\)/,
      "must reject declared oversized JSON responses before reading the body."
    ],
    [
      /if\s*\(!hasJsonResponseContentType\(response\.headers\)\)\s*\{[\s\S]*return\s+undefined[\s\S]*\}[\s\S]*const\s+bytes\s*=\s*await\s+response\.arrayBuffer\(\)/,
      "must reject non-JSON response content types before reading the body."
    ],
    [
      /export\s+function\s+hasJsonResponseContentType\(headers:\s*Pick<Headers,\s*["']get["']>\)/,
      "must expose a testable JSON response content-type helper."
    ],
    [
      /export\s+function\s+hasOversizedJsonResponseLength\(headers:\s*Pick<Headers,\s*["']get["']>\)/,
      "must expose a testable declared response-length helper."
    ],
    [
      /headers\.get\(["']content-type["']\)/,
      "must inspect the Content-Type header before JSON response parsing."
    ],
    [
      /mediaType\s*===\s*["']application\/json["'][\s\S]*mediaType\.endsWith\(["']\+json["']\)/,
      "must accept application/json and structured +json response media types."
    ],
    [
      /headers\.get\(["']content-length["']\)/,
      "must inspect the Content-Length header before JSON response parsing."
    ],
    [
      /\/\^\\d\+\$\/\.test\(normalized\)/,
      "must ignore malformed Content-Length values."
    ],
    [
      /Number\(normalized\)\s*>\s*MAX_JSON_RESPONSE_CHARS/,
      "must compare declared response length to the shared cap."
    ],
    [
      /text\.length\s*>\s*MAX_JSON_RESPONSE_CHARS/,
      "must still cap undeclared JSON response text after reading."
    ],
    [
      /export\s+function\s+parseJsonResponseBytes\(bytes:\s*ArrayBuffer\)/,
      "must expose a testable JSON response byte decoder."
    ],
    [
      /bytes\.byteLength\s*===\s*0[\s\S]*bytes\.byteLength\s*>\s*MAX_JSON_RESPONSE_CHARS/,
      "must reject empty and oversized JSON response byte payloads."
    ],
    [
      /new\s+TextDecoder\(["']utf-8["'],\s*\{\s*fatal:\s*true\s*\}\)\.decode\(bytes\)/,
      "must reject invalid UTF-8 JSON response bytes."
    ],
    [
      /let\s+fatalUtf8DecoderSupported:\s*boolean\s*\|\s*null\s*=\s*null[\s\S]*let\s+fatalUtf8DecoderConstructor:\s*typeof\s+TextDecoder\s*\|\s*undefined[\s\S]*function\s+hasFatalUtf8Decoder\(\)[\s\S]*decoderConstructor\s*=\s*typeof\s+TextDecoder\s*===\s*["']function["'][\s\S]*fatalUtf8DecoderConstructor\s*===\s*decoderConstructor[\s\S]*new\s+decoderConstructor\(["']utf-8["'],\s*\{\s*fatal:\s*true\s*\}\)[\s\S]*decode\(new\s+Uint8Array\(\[\s*0xc0,\s*0x80\s*\]\)\)[\s\S]*fatalUtf8DecoderSupported\s*=\s*false[\s\S]*fatalUtf8DecoderSupported\s*=\s*true/,
      "must verify fatal UTF-8 decoder support before trusting native TextDecoder."
    ],
    [
      /export\s+function\s+decodeUtf8ResponseBytes\(bytes:\s*ArrayBuffer\)[\s\S]*hasFatalUtf8Decoder\(\)[\s\S]*new\s+TextDecoder\(["']utf-8["'],\s*\{\s*fatal:\s*true\s*\}\)\.decode\(bytes\)[\s\S]*decodeUtf8ResponseBytesFallback\(bytes\)/,
      "must keep a fatal UTF-8 decoder fallback when native TextDecoder is absent or non-fatal."
    ],
    [
      /function\s+decodeUtf8ResponseBytesFallback\(bytes:\s*ArrayBuffer\)[\s\S]*new\s+Uint8Array\(bytes\)[\s\S]*utf8Sequence\(first\)[\s\S]*\(next\s*&\s*0xc0\)\s*!==\s*0x80[\s\S]*String\.fromCodePoint\(codePoint\)/,
      "must manually validate UTF-8 continuation bytes before fallback decoding."
    ],
    [
      /function\s+utf8Sequence\(first:\s*number\)[\s\S]*first\s*>=\s*0xc2[\s\S]*first\s*<=\s*0xdf[\s\S]*first\s*>=\s*0xe0[\s\S]*first\s*<=\s*0xef[\s\S]*first\s*>=\s*0xf0[\s\S]*first\s*<=\s*0xf4/,
      "must reject overlong and out-of-range UTF-8 lead bytes in fallback decoding."
    ],
    [
      /const\s+bytes\s*=\s*await\s+response\.arrayBuffer\(\)[\s\S]*parseJsonResponseBytes\(bytes\)/,
      "must parse API response bytes through the fatal UTF-8 JSON helper."
    ],
    [
      /try\s*\{\s*const\s+bytes\s*=\s*await\s+response\.arrayBuffer\(\)[\s\S]*return\s+parseJsonResponseBytes\(bytes\)[\s\S]*\}\s*catch\s*\{[\s\S]*return\s+undefined[\s\S]*\}/,
      "must fail soft when API response body reads fail."
    ],
    [
      /const\s+apiErrorMessageSchema\s*=\s*z[\s\S]*\.string\(\)[\s\S]*\.transform\(normalizeApiErrorMessage\)[\s\S]*\.pipe\(z\.string\(\)\.min\(1\)\.max\(300\)\)/,
      "must normalize and bound API error messages before UI display."
    ],
    [
      /function\s+normalizeApiErrorMessage\(value:\s*string\)[\s\S]*\.replace\(\/\[\\u0000-\\u001F\\u007F\]\+\/g,\s*["']\s["']\)[\s\S]*\.replace\(\/\\s\+\/g,\s*["']\s["']\)[\s\S]*\.trim\(\)/,
      "must collapse control characters and whitespace in API error messages."
    ],
    [
      /const\s+errorSchema\s*=\s*z\.object\(\{[\s\S]*message:\s*apiErrorMessageSchema[\s\S]*\}\)\.strict\(\)/,
      "must parse error envelopes through the normalized error-message schema."
    ],
    [
      /function\s+parseSuccessfulResponsePayload<T>\(\s*payload:\s*unknown,\s*schema:\s*z\.ZodType<T>,\s*status:\s*number\s*\):\s*T\s*\{[\s\S]*schema\.safeParse\(payload\)[\s\S]*if\s*\(!parsed\.success\)\s*\{[\s\S]*["']Invalid server response\.["'][\s\S]*["']invalid_response["'][\s\S]*return\s+parsed\.data;/,
      "must convert malformed successful API responses into stable client errors."
    ],
    [
      /response\.status\s*===\s*204[\s\S]*return\s+parseSuccessfulResponsePayload\(undefined,\s*schema,\s*response\.status\)[\s\S]*return\s+parseSuccessfulResponsePayload\(payload,\s*schema,\s*response\.status\)/,
      "must validate successful response bodies through the stable response parser."
    ]
  ];
  for (const [pattern, message] of requiredPatterns) {
    if (!pattern.test(text)) {
      errors.push(`${relPath} ${message}`);
    }
  }
}

function checkFrontendApiErrorClassBounds(errors, root, filePath, relPath, text) {
  if (!isFrontendApiErrorClassFile(root, filePath)) {
    return;
  }

  const requiredPatterns = [
    [
      /const\s+MAX_API_ERROR_MESSAGE_LENGTH\s*=\s*300\b/,
      "must define the shared API client error message cap."
    ],
    [
      /const\s+MAX_API_ERROR_CODE_LENGTH\s*=\s*80\b/,
      "must define the shared API client error code cap."
    ],
    [
      /function\s+normalizeClientErrorMessage\(value:\s*string\)[\s\S]*\.replace\(\/\[\\u0000-\\u001F\\u007F\]\+\/g,\s*["']\s["']\)[\s\S]*\.replace\(\/\\s\+\/g,\s*["']\s["']\)[\s\S]*\.trim\(\)[\s\S]*\.slice\(0,\s*MAX_API_ERROR_MESSAGE_LENGTH\)[\s\S]*CLIENT_ERROR_FALLBACK_MESSAGE/,
      "must normalize, bound, and fallback direct API client error messages."
    ],
    [
      /function\s+normalizeClientErrorCode\(value:\s*string\)[\s\S]*\.toLowerCase\(\)[\s\S]*\.replace\(\/\[\^a-z0-9_\]\+\/g,\s*["']_["']\)[\s\S]*\.slice\(0,\s*MAX_API_ERROR_CODE_LENGTH\)[\s\S]*CLIENT_ERROR_FALLBACK_CODE/,
      "must normalize, bound, and fallback direct API client error codes."
    ],
    [
      /function\s+normalizeClientErrorStatus\(value:\s*number\)[\s\S]*Number\.isInteger\(value\)[\s\S]*value\s*>=\s*0[\s\S]*value\s*<=\s*599[\s\S]*:\s*0/,
      "must normalize direct API client error statuses."
    ],
    [
      /constructor\(\s*message:\s*string,\s*status:\s*number,\s*code:\s*string\s*\)[\s\S]*super\(normalizeClientErrorMessage\(message\)\)[\s\S]*this\.status\s*=\s*normalizeClientErrorStatus\(status\)[\s\S]*this\.code\s*=\s*normalizeClientErrorCode\(code\)/,
      "must route direct API client error constructor inputs through normalized fields."
    ]
  ];
  for (const [pattern, message] of requiredPatterns) {
    if (!pattern.test(text)) {
      errors.push(`${relPath} ${message}`);
    }
  }
}

function checkFrontendApiClientRefreshFailureHandling(errors, root, filePath, relPath, text) {
  if (!isFrontendApiClientFile(root, filePath)) {
    return;
  }

  requirePattern(
    errors,
    text,
    /const\s+tokenResponseSchema\s*=\s*z\.object\(\{[\s\S]*access_token:\s*authTokenSchema,[\s\S]*refresh_token:\s*authTokenSchema,[\s\S]*token_type:\s*z\.literal\(["']bearer["']\),[\s\S]*user:\s*z\.object\(\{\}\)\.passthrough\(\)[\s\S]*\}\)\.strict\(\);/,
    `${relPath} must parse auth refresh responses as the backend TokenResponse envelope before storing tokens.`
  );

  if (isMobileApiClientFile(root, filePath)) {
    requirePattern(
      errors,
      text,
      /const\s+accessToken\s*=\s*options\.authenticated\s*===\s*false\s*\?\s*null\s*:\s*await\s+getAccessToken\(\);\s*if\s*\(\s*options\.authenticated\s*!==\s*false\s*&&\s*!accessToken\s*\)\s*\{[\s\S]*await\s+clearTokens\(\);[\s\S]*notifyAuthenticationExpired\(\);[\s\S]*if\s*\(\s*!options\.allowAnonymousRetry\s*\)\s*\{[\s\S]*throw\s+new\s+ApiClientError\(\s*["']Authentication is required\./,
      `${relPath} must clear mobile tokens and notify auth expiry when an authenticated request has no access token.`
    );
    requirePattern(
      errors,
      text,
      /const\s+refreshToken\s*=\s*await\s+getRefreshToken\(\);\s*if\s*\(!refreshToken\)\s*\{[\s\S]*await\s+clearTokens\(\);[\s\S]*notifyAuthenticationExpired\(\);[\s\S]*return\s+null/,
      `${relPath} must clear mobile tokens and notify auth expiry when refresh cannot find a refresh token.`
    );
    requirePattern(
      errors,
      text,
      /if\s*\(!parsed\.success\)\s*\{\s*await\s+clearTokens\(\);\s*notifyAuthenticationExpired\(\);\s*throw\s+new\s+ApiClientError/,
      `${relPath} must clear mobile tokens and notify auth expiry when refresh returns an invalid token envelope.`
    );
    requirePattern(
      errors,
      text,
      /try\s*\{[\s\S]*await\s+storeTokens\(\{[\s\S]*accessToken:\s*parsed\.data\.access_token,[\s\S]*refreshToken:\s*parsed\.data\.refresh_token[\s\S]*\}\);[\s\S]*\}\s*catch\s*\{[\s\S]*await\s+clearTokens\(\);[\s\S]*notifyAuthenticationExpired\(\);[\s\S]*throw\s+new\s+ApiClientError\(\s*["']Authentication refresh could not be stored\./,
      `${relPath} must clear mobile tokens and notify auth expiry when refreshed token storage fails.`
    );
    return;
  }

  if (isAdminApiClientFile(root, filePath)) {
    requirePattern(
      errors,
      text,
      /if\s*\(!parsed\.success\)\s*\{\s*clearAdminSession\(\);\s*throw\s+new\s+ApiError/,
      `${relPath} must clear the admin session when refresh returns an invalid token envelope.`
    );
    requirePattern(
      errors,
      text,
      /try\s*\{[\s\S]*storeAdminTokens\(\{[\s\S]*accessToken:\s*parsed\.data\.access_token,[\s\S]*refreshToken:\s*parsed\.data\.refresh_token[\s\S]*\}\);[\s\S]*\}\s*catch\s*\{[\s\S]*clearAdminSession\(\);[\s\S]*throw\s+new\s+ApiError\(\s*["']Authentication refresh could not be stored\./,
      `${relPath} must clear the admin session when refreshed token storage fails.`
    );
  }
}

function checkNoDirectAdminTokenAccess(errors, root, filePath, relPath, text) {
  const adminSrcRoot = resolve(root, "admin", "src");
  if (
    !(filePath === adminSrcRoot || filePath.startsWith(`${adminSrcRoot}${sep}`)) ||
    filePath === resolve(root, "admin", "src", "api", "client.ts")
  ) {
    return;
  }
  if (
    /\badmin(?:Access|Refresh)TokenKey\b/.test(text) ||
    /localStorage\.(?:getItem|setItem|removeItem)\(\s*["']admin_(?:access|refresh)_token["']/.test(text)
  ) {
    errors.push(`${relPath} accesses admin token storage directly; use shared admin token helpers from the API client.`);
  }
}

function checkAdminApiClientTokenStorageFailureHandling(errors, root, filePath, relPath, text) {
  if (!isAdminApiClientFile(root, filePath)) {
    return;
  }

  const requiredPatterns = [
    [
      /function\s+readAdminStorageItem\(key:\s*string,\s*storage:\s*Pick<Storage,\s*["']getItem["']>\)[\s\S]*try\s*\{[\s\S]*storage\.getItem\(key\)[\s\S]*\}\s*catch\s*\{[\s\S]*return\s+null/,
      "must fail closed when admin token storage reads throw."
    ],
    [
      /function\s+writeAdminStorageItem\(\s*key:\s*string,\s*value:\s*string,\s*storage:\s*Pick<Storage,\s*["']setItem["']>\s*\)[\s\S]*try\s*\{[\s\S]*storage\.setItem\(key,\s*value\)[\s\S]*return\s+true[\s\S]*\}\s*catch\s*\{[\s\S]*return\s+false/,
      "must report failed admin token storage writes without throwing raw browser errors."
    ],
    [
      /function\s+removeAdminStorageItem\(key:\s*string,\s*storage:\s*Pick<Storage,\s*["']removeItem["']>\)[\s\S]*try\s*\{[\s\S]*storage\.removeItem\(key\)[\s\S]*return\s+true[\s\S]*\}\s*catch\s*\{[\s\S]*return\s+false/,
      "must ignore browser token storage removal failures."
    ],
    [
      /function\s+resolveAdminTokenStorage\(\):\s*Storage\s*\|\s*null\s*\{[\s\S]*try\s*\{[\s\S]*return\s+window\.localStorage[\s\S]*\}\s*catch\s*\{[\s\S]*return\s+null/,
      "must fail closed when the admin token storage object is unavailable."
    ],
    [
      /export\s+function\s+hasStoredAdminAccessToken\([\s\S]*=\s*resolveAdminTokenStorage\(\)[\s\S]*if\s*\(!storage\)\s*\{[\s\S]*return\s+false/,
      "must fail closed before admin shell render when browser token storage access fails."
    ],
    [
      /export\s+function\s+storeAdminTokens\([\s\S]*=\s*resolveAdminTokenStorage\(\)[\s\S]*if\s*\(!storage\)\s*\{[\s\S]*throw\s+new\s+ApiError\(["']Admin session could not be stored\.["'],\s*0,\s*["']admin_storage_unavailable["']\)/,
      "must turn unavailable browser token storage into a stable client error."
    ],
    [
      /export\s+function\s+clearStoredAdminTokens\([\s\S]*=\s*resolveAdminTokenStorage\(\)[\s\S]*if\s*\(!storage\)\s*\{[\s\S]*return/,
      "must ignore admin token cleanup when browser token storage access fails."
    ],
    [
      /function\s+readStoredAdminToken\(\s*key:\s*string,\s*storage:\s*Pick<Storage,\s*["']getItem["']\s*\|\s*["']removeItem["']>\s*\)[\s\S]*readAdminStorageItem\(key,\s*storage\)[\s\S]*removeAdminStorageItem\(key,\s*storage\)/,
      "must read and clean admin tokens through fail-soft storage helpers."
    ],
    [
      /export\s+function\s+clearStoredAdminTokens\([\s\S]*removeAdminStorageItem\(adminAccessTokenKey,\s*storage\)[\s\S]*removeAdminStorageItem\(adminRefreshTokenKey,\s*storage\)/,
      "must clear admin tokens through fail-soft storage helpers."
    ],
    [
      /export\s+function\s+clearAdminSession\(\)[\s\S]*clearStoredAdminTokens\(\);[\s\S]*dispatchAdminAuthExpiredEvent\(\)/,
      "must clear the admin session through the fail-soft auth-expired event dispatcher."
    ],
    [
      /function\s+dispatchAdminAuthExpiredEvent\(\)[\s\S]*try\s*\{[\s\S]*window\.dispatchEvent\(new\s+Event\(adminAuthExpiredEvent\)\)[\s\S]*return\s+true[\s\S]*\}\s*catch\s*\{[\s\S]*return\s+false/,
      "must fail soft when admin auth-expired event dispatch fails."
    ],
    [
      /export\s+function\s+subscribeToAdminAuthExpired\(listener:\s*\(\)\s*=>\s*void\)[\s\S]*try\s*\{[\s\S]*window\.addEventListener\(adminAuthExpiredEvent,\s*listener\)[\s\S]*\}\s*catch\s*\{[\s\S]*return\s+\(\)\s*=>\s*undefined[\s\S]*return\s+\(\)\s*=>\s*\{[\s\S]*try\s*\{[\s\S]*window\.removeEventListener\(adminAuthExpiredEvent,\s*listener\)[\s\S]*\}\s*catch\s*\{/,
      "must fail soft when admin auth-expired listener registration or cleanup fails."
    ],
    [
      /export\s+function\s+storeAdminTokens\([\s\S]*writeAdminStorageItem\(adminAccessTokenKey,\s*accessToken,\s*storage\)[\s\S]*writeAdminStorageItem\(adminRefreshTokenKey,\s*refreshToken,\s*storage\)[\s\S]*clearStoredAdminTokens\(storage\)[\s\S]*new\s+ApiError\(["']Admin session could not be stored\.["'],\s*0,\s*["']admin_storage_unavailable["']\)/,
      "must turn admin token storage write failures into stable client errors."
    ]
  ];

  for (const [pattern, message] of requiredPatterns) {
    if (!pattern.test(text)) {
      errors.push(`${relPath} ${message}`);
    }
  }
}

function checkMobileSessionSecureStoreFailureHandling(errors, root, filePath, relPath, text) {
  if (filePath !== resolve(root, "mobile", "src", "shared", "api", "session.ts")) {
    return;
  }

  const requiredPatterns = [
    [
      /function\s+readSecureStoreItem\(key:\s*string\)[\s\S]*try\s*\{[\s\S]*SecureStore\.getItemAsync\(key\)[\s\S]*\}\s*catch\s*\{[\s\S]*return\s+null/,
      "must fail closed when secure token storage reads throw."
    ],
    [
      /function\s+writeSecureStoreItem\(key:\s*string,\s*value:\s*string\)[\s\S]*try\s*\{[\s\S]*SecureStore\.setItemAsync\(key,\s*value\)[\s\S]*return\s+true[\s\S]*\}\s*catch\s*\{[\s\S]*return\s+false/,
      "must report failed secure token storage writes without leaking raw platform errors."
    ],
    [
      /function\s+removeSecureStoreItem\(key:\s*string\)[\s\S]*try\s*\{[\s\S]*SecureStore\.deleteItemAsync\(key\)[\s\S]*return\s+true[\s\S]*\}\s*catch\s*\{[\s\S]*return\s+false/,
      "must ignore secure token storage removal failures."
    ],
    [
      /export\s+async\s+function\s+clearTokens\(\)[\s\S]*removeSecureStoreItem\(accessTokenKey\)[\s\S]*removeSecureStoreItem\(refreshTokenKey\)/,
      "must clear secure tokens through fail-soft storage helpers."
    ],
    [
      /async\s+function\s+getStoredAuthToken\(key:\s*string\)[\s\S]*readSecureStoreItem\(key\)[\s\S]*removeSecureStoreItem\(key\)/,
      "must read and clean secure tokens through fail-soft storage helpers."
    ],
    [
      /export\s+async\s+function\s+storeTokens\([\s\S]*writeSecureStoreItem\(accessTokenKey,\s*input\.accessToken\)[\s\S]*writeSecureStoreItem\(refreshTokenKey,\s*input\.refreshToken\)[\s\S]*await\s+clearTokens\(\)[\s\S]*throw\s+new\s+Error\(["']Auth session could not be stored\.["']\)/,
      "must clear partial secure tokens and throw a stable error when secure token writes fail."
    ],
    [
      /export\s+function\s+notifyAuthenticationExpired\(\)[\s\S]*authenticationExpiredListeners\.forEach\(\(listener\)\s*=>\s*\{[\s\S]*try\s*\{[\s\S]*listener\(\)[\s\S]*\}\s*catch\s*\{/,
      "must isolate failing authentication-expired listeners."
    ]
  ];

  for (const [pattern, message] of requiredPatterns) {
    if (!pattern.test(text)) {
      errors.push(`${relPath} ${message}`);
    }
  }
}

function checkAdminShellLogoutReloadFailureHandling(errors, root, filePath, relPath, text) {
  if (filePath !== resolve(root, "admin", "src", "components", "AdminShell.tsx")) {
    return;
  }

  const requiredPatterns = [
    [
      /async\s+function\s+logoutAdmin\(\)\s*\{\s*const\s+refreshToken\s*=\s*getStoredAdminRefreshToken\(\);\s*clearAdminSession\(\);\s*try\s*\{[\s\S]*if\s*\(refreshToken\)\s*\{[\s\S]*await\s+logout\(refreshToken\);[\s\S]*\}[\s\S]*\}\s*finally\s*\{[\s\S]*reloadAdminWindow\(\);[\s\S]*\}/,
      "must clear the local admin session before awaiting server logout and route logout reload through the fail-soft reload helper."
    ],
    [
      /function\s+reloadAdminWindow\(\)[\s\S]*try\s*\{[\s\S]*window\.location\.reload\(\);[\s\S]*return\s+true[\s\S]*\}\s*catch\s*\{[\s\S]*return\s+false/,
      "must fail soft when browser logout reload fails."
    ]
  ];

  for (const [pattern, message] of requiredPatterns) {
    if (!pattern.test(text)) {
      errors.push(`${relPath} ${message}`);
    }
  }
}

function checkMobileNativeUrlHelper(errors, root, filePath, relPath, text) {
  if (filePath !== resolve(root, "mobile", "src", "shared", "utils", "openNativeUrl.ts")) {
    return;
  }

  const requiredPatterns = [
    [
      /export\s+type\s+NativeUrlKind\s*=\s*["']http["']\s*\|\s*["']maps["']\s*\|\s*["']phone["']/,
      "must expose explicit native URL intent types."
    ],
    [
      /kind\s*===\s*["']phone["'][\s\S]*\^tel:\\\+\?\\d\{3,20\}/,
      "must bound phone URLs to normalized tel links."
    ],
    [
      /kind\s*===\s*["']maps["'][\s\S]*\^https:\\\/\\\/www\\\.google\\\.com\\\/maps\\\/dir\\\/\\\?/,
      "must restrict map URLs to the canonical Google Maps directions endpoint."
    ],
    [
      /function\s+isPublicHttpNativeUrl\(url:\s*string\)[\s\S]*new\s+URL\(url\)[\s\S]*\[(?:["'])http:(?:["']),\s*(?:["'])https:(?:["'])\]\.includes\(parsed\.protocol\)[\s\S]*!parsed\.username[\s\S]*!parsed\.password[\s\S]*isPublicNativeHostname\(parsed\.hostname\)[\s\S]*function\s+isPublicNativeHostname\(hostname:\s*string\)[\s\S]*normalized\s*===\s*["']localhost["'][\s\S]*normalized\.endsWith\(["']\.localhost["']\)[\s\S]*isPrivateIpv4Address\(normalized\)[\s\S]*isPrivateIpv6Address\(normalized\)[\s\S]*isValidDnsHostname\(normalized\)/,
      "must restrict HTTP URLs to credential-free public HTTP(S) links."
    ],
    [
      /const\s+canOpen\s*=\s*await\s+Linking\.canOpenURL\(normalizedUrl\)[\s\S]*if\s*\(!canOpen\)\s*\{[\s\S]*return\s+false[\s\S]*await\s+Linking\.openURL\(normalizedUrl\)[\s\S]*return\s+true/,
      "must check native URL support before opening links."
    ],
    [
      /try\s*\{[\s\S]*Linking\.canOpenURL\(normalizedUrl\)[\s\S]*Linking\.openURL\(normalizedUrl\)[\s\S]*\}\s*catch\s*\{[\s\S]*return\s+false/,
      "must fail soft when native URL checks or opens throw."
    ]
  ];

  for (const [pattern, message] of requiredPatterns) {
    if (!pattern.test(text)) {
      errors.push(`${relPath} ${message}`);
    }
  }
}

function checkMobileNativeShareHelper(errors, root, filePath, relPath, text) {
  if (filePath !== resolve(root, "mobile", "src", "shared", "utils", "shareNativeText.ts")) {
    return;
  }

  const requiredPatterns = [
    [
      /export\s+const\s+MAX_NATIVE_SHARE_MESSAGE_LENGTH\s*=\s*500\b/,
      "must keep native share messages length-bounded."
    ],
    [
      /export\s+type\s+NativeShareOutcome\s*=\s*["']shared["']\s*\|\s*["']dismissed["']\s*\|\s*["']failed["']/,
      "must expose explicit native share outcomes."
    ],
    [
      /function\s+normalizeNativeShareMessage\(message:\s*string\)[\s\S]*\.replace\(\/\[\\u0000-\\u001F\\u007F\]\+\/g,\s*["']\s["']\)[\s\S]*\.replace\(\/\\s\+\/g,\s*["']\s["']\)[\s\S]*\.trim\(\)[\s\S]*\.slice\(0,\s*MAX_NATIVE_SHARE_MESSAGE_LENGTH\)/,
      "must normalize and bound native share messages before opening the share sheet."
    ],
    [
      /const\s+normalizedMessage\s*=\s*normalizeNativeShareMessage\(message\)[\s\S]*if\s*\(!normalizedMessage\)\s*\{[\s\S]*return\s+["']failed["'][\s\S]*Share\.share\(\{\s*message:\s*normalizedMessage\s*\}\)/,
      "must reject blank native share messages before invoking the native share sheet."
    ],
    [
      /result\.action\s*===\s*Share\.dismissedAction\s*\?\s*["']dismissed["']\s*:\s*["']shared["']/,
      "must distinguish dismissed native share sheets from completed shares."
    ],
    [
      /try\s*\{[\s\S]*Share\.share\(\{\s*message:\s*normalizedMessage\s*\}\)[\s\S]*\}\s*catch\s*\{[\s\S]*return\s+["']failed["']/,
      "must fail soft when native sharing throws."
    ]
  ];

  for (const [pattern, message] of requiredPatterns) {
    if (!pattern.test(text)) {
      errors.push(`${relPath} ${message}`);
    }
  }
}

function checkNoDirectMobileLocalStorageAccess(errors, root, filePath, relPath, text) {
  const mobileSrcRoot = resolve(root, "mobile", "src");
  if (
    !(filePath === mobileSrcRoot || filePath.startsWith(`${mobileSrcRoot}${sep}`)) ||
    filePath === resolve(root, "mobile", "src", "shared", "storage", "localStorage.ts")
  ) {
    return;
  }

  if (
    /import(?:\s+type)?\s+\{[^}]*\blocalStorage\b[^}]*\}\s+from\s+["'][^"']*shared\/storage\/localStorage["']/.test(text) ||
    /\blocalStorage\.(?:getString|set|delete|getAllKeys|clearAll)\s*\(/.test(text)
  ) {
    errors.push(`${relPath} accesses raw mobile localStorage directly; use safe helpers from shared storage/localStorage.`);
  }
}

function checkMobileLocalStorageHelperBounds(errors, root, filePath, relPath, text) {
  if (filePath !== resolve(root, "mobile", "src", "shared", "storage", "localStorage.ts")) {
    return;
  }

  const requiredPatterns = [
    [
      /export\s+const\s+LOCAL_STORAGE_KEY_MAX_CHARS\s*=\s*160\b/,
      "must define a tight mobile local-storage key cap."
    ],
    [
      /import\s+\{\s*LOCAL_STORAGE_VALUE_MAX_CHARS\s*\}\s+from\s+["']\.\/storageLimits["'];/,
      "must share the mobile local-storage value cap with JSON cache serialization."
    ],
    [
      /const\s+safeLocalStorageKeyPattern\s*=\s*\/\^\[A-Za-z0-9:_-\]\+\$\/;/,
      "must restrict new local-storage read/write keys to storage-safe characters."
    ],
    [
      /export\s+function\s+isBoundedLocalStorageKey\(key:\s*string\)[\s\S]*key\.length\s*>\s*0[\s\S]*key\.length\s*<=\s*LOCAL_STORAGE_KEY_MAX_CHARS/,
      "must expose a bounded-key helper for cleanup-safe operations."
    ],
    [
      /export\s+function\s+isSafeLocalStorageKey\(key:\s*string\)[\s\S]*isBoundedLocalStorageKey\(key\)[\s\S]*safeLocalStorageKeyPattern\.test\(key\)/,
      "must expose a storage-safe key helper for reads and writes."
    ],
    [
      /export\s+function\s+isBoundedLocalStorageValue\(value:\s*string\)[\s\S]*value\.length\s*>\s*0[\s\S]*value\.length\s*<=\s*LOCAL_STORAGE_VALUE_MAX_CHARS/,
      "must expose a bounded-value helper for local-storage payloads."
    ],
    [
      /export\s+function\s+readLocalString\(key:\s*string\)\s*\{[\s\S]*if\s*\(!isSafeLocalStorageKey\(key\)\)\s*\{[\s\S]*return\s+undefined[\s\S]*const\s+value\s*=\s*localStorage\.getString\(key\)[\s\S]*isBoundedLocalStorageValue\(value\)[\s\S]*undefined/,
      "must reject unsafe read keys and unbounded read values before returning MMKV data."
    ],
    [
      /export\s+function\s+writeLocalString\(key:\s*string,\s*value:\s*string\)\s*\{[\s\S]*if\s*\(!isSafeLocalStorageKey\(key\)\s*\|\|\s*!isBoundedLocalStorageValue\(value\)\)\s*\{[\s\S]*return\s+false[\s\S]*localStorage\.set\(key,\s*value\)/,
      "must reject unsafe write keys and unbounded values before touching MMKV."
    ],
    [
      /export\s+function\s+deleteLocalValue\(key:\s*string\)\s*\{[\s\S]*if\s*\(!isBoundedLocalStorageKey\(key\)\)\s*\{[\s\S]*return\s+false[\s\S]*localStorage\.delete\(key\)/,
      "must keep deletes bounded while allowing cleanup of legacy keys."
    ],
    [
      /export\s+function\s+readLocalKeys\(\)\s*\{[\s\S]*localStorage\.getAllKeys\(\)\.filter\(isBoundedLocalStorageKey\)/,
      "must filter enumerated MMKV keys through the bounded-key helper."
    ]
  ];

  for (const [pattern, message] of requiredPatterns) {
    if (!pattern.test(text)) {
      errors.push(`${relPath} ${message}`);
    }
  }
}

function checkMobileJsonCacheBounds(errors, root, filePath, relPath, text) {
  if (filePath !== resolve(root, "mobile", "src", "shared", "storage", "jsonCache.ts")) {
    return;
  }

  const requiredPatterns = [
    [
      /import\s+\{\s*LOCAL_STORAGE_VALUE_MAX_CHARS\s*\}\s+from\s+["']\.\/storageLimits["'];/,
      "must share the mobile local-storage value cap."
    ],
    [
      /export\s+const\s+LOCAL_JSON_CACHE_MAX_CHARS\s*=\s*LOCAL_STORAGE_VALUE_MAX_CHARS\b/,
      "must expose the JSON cache cap from the shared storage value limit."
    ],
    [
      /export\s+function\s+parseLocalJsonCache\(value:\s*string\s*\|\s*null\s*\|\s*undefined\)[\s\S]*!value\s*\|\|\s*value\.length\s*>\s*LOCAL_JSON_CACHE_MAX_CHARS[\s\S]*return\s+null[\s\S]*JSON\.parse\(value\)/,
      "must reject empty and oversized JSON cache values before parsing."
    ],
    [
      /export\s+function\s+stringifyLocalJsonCache\(value:\s*unknown\)[\s\S]*JSON\.stringify\(value\)[\s\S]*serialized\.length\s*<=\s*LOCAL_JSON_CACHE_MAX_CHARS\s*\?\s*serialized\s*:\s*null/,
      "must reject oversized JSON cache serialization before storage."
    ]
  ];

  for (const [pattern, message] of requiredPatterns) {
    if (!pattern.test(text)) {
      errors.push(`${relPath} ${message}`);
    }
  }
}

function isExpoRouteFile(root, filePath) {
  const mobileAppRoot = resolve(root, "mobile", "src", "app");
  return filePath === mobileAppRoot || filePath.startsWith(`${mobileAppRoot}${sep}`);
}

function isFrontendApiClientFile(root, filePath) {
  return [
    resolve(root, "mobile", "src", "shared", "api", "client.ts"),
    resolve(root, "admin", "src", "api", "client.ts"),
  ].includes(filePath);
}

function isFrontendApiErrorClassFile(root, filePath) {
  return [
    resolve(root, "mobile", "src", "shared", "api", "errors.ts"),
    resolve(root, "admin", "src", "api", "client.ts"),
  ].includes(filePath);
}

function isFrontendApiClientTestFile(root, filePath) {
  return [
    resolve(root, "mobile", "src", "shared", "api", "client.test.ts"),
    resolve(root, "mobile", "src", "shared", "api", "clientRefresh.test.ts"),
    resolve(root, "admin", "src", "api", "client.test.ts"),
  ].includes(filePath);
}

function isFrontendPrimaryApiClientTestFile(root, filePath) {
  return [
    resolve(root, "mobile", "src", "shared", "api", "client.test.ts"),
    resolve(root, "admin", "src", "api", "client.test.ts"),
  ].includes(filePath);
}

function isMobileApiClientFile(root, filePath) {
  return filePath === resolve(root, "mobile", "src", "shared", "api", "client.ts");
}

function isAdminApiClientFile(root, filePath) {
  return filePath === resolve(root, "admin", "src", "api", "client.ts");
}

function isExpoLayoutFile(filePath) {
  return filePath.endsWith(`${sep}_layout.tsx`);
}

function walk(directory) {
  const entries = readdirSync(directory, { withFileTypes: true });
  const paths = [];
  for (const entry of entries) {
    const childPath = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      if (["node_modules", "dist", "build", ".expo"].includes(entry.name)) {
        continue;
      }
      paths.push(...walk(childPath));
    } else if (entry.isFile() && isSourceFile(childPath)) {
      paths.push(childPath);
    }
  }
  return paths;
}

function isSourceFile(filePath) {
  return /\.(py|ts|tsx)$/.test(filePath);
}

function isTypeScriptSource(filePath) {
  return /\.(ts|tsx)$/.test(filePath);
}

function isPythonRouterFile(filePath) {
  return /(?:^|[\\/])[^\\/]*router\.py$/.test(filePath);
}

function isDeclarationFile(filePath) {
  return filePath.endsWith(".d.ts");
}

function isTestFile(filePath) {
  return /\.(test|spec)\.(ts|tsx)$/.test(filePath);
}

function displayPath(root, filePath) {
  return relative(root, filePath).split(sep).join("/");
}

function requirePattern(errors, text, pattern, message) {
  if (!pattern.test(text)) {
    errors.push(message);
  }
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
