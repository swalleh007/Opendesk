export const humanize = (s: string) =>
  s
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase());

export function timeAgo(iso: string | Date) {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const diff = Date.now() - d.getTime();
  const abs = Math.abs(diff);
  const future = diff < 0;
  const units: [number, string][] = [
    [365 * 86_400_000, "y"],
    [30 * 86_400_000, "mo"],
    [86_400_000, "d"],
    [3_600_000, "h"],
    [60_000, "m"],
  ];
  for (const [ms, label] of units) {
    if (abs >= ms) {
      const n = Math.floor(abs / ms);
      return future ? `in ${n}${label}` : `${n}${label} ago`;
    }
  }
  return future ? "in <1m" : "just now";
}

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

export const formatMinutes = (m: number | null | undefined) => {
  if (m === null || m === undefined) return "—";
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.round((m / 60) * 10) / 10}h`;
  return `${Math.round((m / 1440) * 10) / 10}d`;
};

export const splitTags = (tags: string) => tags.split(/\s+/).filter(Boolean);

export type SlaState = { label: string; tone: "ok" | "warn" | "breach" } | null;

export function slaState(t: { status: string; firstReplyDueAt: string | null; resolutionDueAt: string | null; firstRepliedAt: string | null }): SlaState {
  if (["SOLVED", "CLOSED"].includes(t.status)) return null;
  const now = Date.now();
  const target = !t.firstRepliedAt && t.firstReplyDueAt ? t.firstReplyDueAt : t.resolutionDueAt;
  if (!target) return null;
  const kind = !t.firstRepliedAt && t.firstReplyDueAt ? "reply" : "resolve";
  const due = new Date(target).getTime();
  if (due < now) return { label: `${kind} breached ${timeAgo(target)}`, tone: "breach" };
  const tone = due - now < 3_600_000 ? "warn" : "ok";
  return { label: `${kind} ${timeAgo(target)}`, tone };
}
