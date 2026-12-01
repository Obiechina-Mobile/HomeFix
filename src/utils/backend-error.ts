const schemaSetupErrorCodes = new Set([
  "42P01",
  "42703",
  "42883",
  "PGRST202",
  "PGRST204",
  "PGRST205",
]);

export function getFriendlyBackendError(
  error: unknown,
  fallback: string,
  operation = "backend request",
): string {
  if (typeof error !== "object" || error === null) return fallback;

  const record = error as { code?: unknown; message?: unknown; name?: unknown };
  if (
    typeof record.code === "string" &&
    schemaSetupErrorCodes.has(record.code)
  ) {
    console.error(
      `[HomeFix] ${operation} failed with ${record.code}: ${
        typeof record.message === "string" ? record.message : "schema error"
      }`,
    );
    return "HomeFix's database setup is incomplete. Please try again later or contact support.";
  }
  if (record.code === "42501") {
    return "Your account does not have permission to access this information. Please sign in with the correct account.";
  }
  if (
    typeof record.message === "string" &&
    /network request failed|failed to fetch|network error/i.test(record.message)
  ) {
    return "Unable to connect to HomeFix. Check your internet connection and try again.";
  }
  if (record.name === "TypeError") {
    return "HomeFix could not complete this request. Please try again.";
  }
  return fallback;
}
