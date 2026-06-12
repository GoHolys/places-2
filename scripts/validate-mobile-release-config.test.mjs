import test from "node:test";
import assert from "node:assert/strict";

import {
  projectIdFromExpoUpdatesUrl,
  validateMobileReleaseConfig
} from "./validate-mobile-release-config.mjs";

const projectId = "8b09097e-857d-4f41-9a0c-53da4ba7fb2c";

test("accepts a canonical EAS release configuration", () => {
  assert.deepEqual(validateMobileReleaseConfig(validConfig()), []);
});

test("requires the canonical EAS update URL shape", () => {
  assert.equal(projectIdFromExpoUpdatesUrl(`https://u.expo.dev/${projectId}`), projectId);

  for (const url of [
    `https://u.expo.dev/${projectId}?channel=production`,
    `https://u.expo.dev/${projectId}#fragment`,
    `https://u.expo.dev/${projectId}/extra`,
    `https://updates.example.com/${projectId}`,
    `http://u.expo.dev/${projectId}`
  ]) {
    assert.equal(projectIdFromExpoUpdatesUrl(url), null);
  }
});

test("rejects mismatched EAS update and project identifiers", () => {
  const config = validConfig();
  config.appConfig.extra.eas.projectId = "11111111-1111-4111-8111-111111111111";

  assert.ok(
    validateMobileReleaseConfig(config).includes(
      "expo.updates.url project UUID must match expo.extra.eas.projectId."
    )
  );
});

test("rejects placeholder native identifiers and reused release channels", () => {
  const config = validConfig();
  config.appConfig.ios.bundleIdentifier = "com.example.app";
  config.appConfig.android.package = "com.placeholder.app";
  config.easConfig.build.production.channel = "preview";

  assert.deepEqual(validateMobileReleaseConfig(config), [
    "mobile/app.json must set expo.ios.bundleIdentifier to a real bundle ID.",
    "mobile/app.json must set expo.android.package to a real application ID.",
    "mobile/eas.json preview and production build channels must be distinct."
  ]);
});

test("rejects weakened EAS build and submit profiles", () => {
  const config = validConfig();
  config.easConfig.cli.version = ">= 13.0.0";
  config.easConfig.cli.appVersionSource = "local";
  config.easConfig.build.development.developmentClient = false;
  config.easConfig.build.development.distribution = "store";
  config.easConfig.build.preview.distribution = "store";
  config.easConfig.build.production.autoIncrement = false;
  delete config.easConfig.submit.production;

  assert.deepEqual(validateMobileReleaseConfig(config), [
    "mobile/eas.json cli.version must require EAS CLI 14.0.0 or newer.",
    "mobile/eas.json cli.appVersionSource must be remote.",
    "mobile/eas.json build.development.developmentClient must be true.",
    "mobile/eas.json build.development.distribution must be internal.",
    "mobile/eas.json build.preview.distribution must be internal.",
    "mobile/eas.json build.production.autoIncrement must be true.",
    "mobile/eas.json submit.production must be configured."
  ]);
});

function validConfig() {
  return {
    appConfig: {
      updates: {
        url: `https://u.expo.dev/${projectId}`
      },
      extra: {
        eas: {
          projectId
        }
      },
      runtimeVersion: {
        policy: "fingerprint"
      },
      ios: {
        bundleIdentifier: "com.smarttourist.discovery"
      },
      android: {
        package: "com.smarttourist.discovery"
      }
    },
    easConfig: {
      cli: {
        version: ">= 14.0.0",
        appVersionSource: "remote"
      },
      build: {
        development: {
          developmentClient: true,
          distribution: "internal"
        },
        preview: {
          distribution: "internal",
          channel: "preview"
        },
        production: {
          autoIncrement: true,
          channel: "production"
        }
      },
      submit: {
        production: {}
      }
    }
  };
}
