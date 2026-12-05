const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  bull: "•",
};

const MAX_HTML_INPUT = 400_000;
export const MAX_DESCRIPTION = 12_000;

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (entity, body: string) => {
    try {
      if (body.startsWith("#x") || body.startsWith("#X")) {
        const code = Number.parseInt(body.slice(2), 16);
        return codePoint(code) ?? entity;
      }
      if (body.startsWith("#")) {
        const code = Number.parseInt(body.slice(1), 10);
        return codePoint(code) ?? entity;
      }
      return NAMED_ENTITIES[body] ?? entity;
    } catch {
      return entity;
    }
  });
}

function codePoint(code: number): string | null {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return null;
  return String.fromCodePoint(code);
}

function stripTags(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|tr|table|section|ul|ol|li)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<[^>]+>/g, " ");
}

function collapse(value: string): string {
  const lines = value
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trim());
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function htmlToText(value: string): string {
  let current = value.length > MAX_HTML_INPUT ? value.slice(0, MAX_HTML_INPUT) : value;
  for (let pass = 0; pass < 2; pass += 1) {
    const decoded = decodeEntities(current);
    if (decoded === current) break;
    current = decoded;
  }
  return collapse(stripTags(current));
}

export function capText(value: string): string {
  const cleaned = value.trim();
  if (cleaned.length <= MAX_DESCRIPTION) return cleaned;
  return `${cleaned.slice(0, MAX_DESCRIPTION).trimEnd()}\n\n[Description truncated.]`;
}
