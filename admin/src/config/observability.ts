export function resolveSentryDsnFromEnvironment(configuredDsn: string | undefined) {
  const sentryDsn = configuredDsn?.trim();
  if (!sentryDsn || sentryDsn.startsWith("${")) {
    return null;
  }
  if (!isValidHttpsDsn(sentryDsn)) {
    throw new Error("VITE_SENTRY_DSN must be a valid HTTPS Sentry DSN.");
  }
  return sentryDsn;
}

function isValidHttpsDsn(value: string) {
  if (/\s/.test(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.password;
  } catch {
    return false;
  }
}
