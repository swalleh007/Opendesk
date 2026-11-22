export const parseTags = (s: string | null | undefined): string[] =>
  (s ?? "")
    .split(/[\s,]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

export const serializeTags = (tags: string[]) => Array.from(new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))).join(" ");
