const MAX_TEXT_SNIPPET_LENGTH = 240;

export function formatTextSnippet(value: string | null | undefined): string {
  const trimmed =
    value
      ?.replace(/[\u0000-\u001F\u007F]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() ?? "";
  if (!trimmed) {
    return "";
  }
  if (trimmed.length <= MAX_TEXT_SNIPPET_LENGTH) {
    return trimmed;
  }
  return `${trimmed.slice(0, MAX_TEXT_SNIPPET_LENGTH).trimEnd()}...`;
}
