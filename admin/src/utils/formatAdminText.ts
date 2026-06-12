const MAX_ADMIN_TEXT_SNIPPET_LENGTH = 240;

export function formatAdminTextSnippet(value: string | null | undefined): string {
  const trimmed =
    value
      ?.replace(/[\u0000-\u001F\u007F]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() ?? "";
  if (!trimmed) {
    return "";
  }
  if (trimmed.length <= MAX_ADMIN_TEXT_SNIPPET_LENGTH) {
    return trimmed;
  }
  return `${trimmed.slice(0, MAX_ADMIN_TEXT_SNIPPET_LENGTH).trimEnd()}...`;
}
