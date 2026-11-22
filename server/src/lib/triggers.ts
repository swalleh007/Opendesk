import { prisma } from "./db.js";
import { parseTags, serializeTags } from "./tags.js";
import { applyChanges, renderPlaceholders, type TicketChanges } from "./tickets.js";

export interface TriggerCondition {
  field: string;
  operator: "is" | "is_not" | "contains" | "not_contains";
  value: string;
}

export type TriggerAction =
  | { type: "set"; field: "status" | "priority" | "type" | "assigneeId" | "groupId"; value: string | number | null }
  | { type: "add_tags"; value: string }
  | { type: "remove_tags"; value: string }
  | { type: "internal_note"; value: string }
  | { type: "public_reply"; value: string };

type Ctx = {
  status: string;
  priority: string;
  type: string;
  channel: string;
  subject: string;
  tags: string[];
  assigneeId: string;
  groupId: string;
  comment: string;
  requester_email: string;
  organizationId: string;
};

export function evaluateCondition(c: TriggerCondition, ctx: Ctx): boolean {
  const raw = ctx[c.field as keyof Ctx];
  if (raw === undefined) return false;
  const value = String(c.value ?? "").toLowerCase();
  if (Array.isArray(raw)) {
    const has = raw.includes(value);
    if (c.operator === "is" || c.operator === "contains") return has;
    return !has;
  }
  const actual = String(raw).toLowerCase();
  switch (c.operator) {
    case "is":
      return actual === value;
    case "is_not":
      return actual !== value;
    case "contains":
      return actual.includes(value);
    case "not_contains":
      return !actual.includes(value);
    default:
      return false;
  }
}

/**
 * Runs active triggers for a ticket event. Each trigger fires at most once per
 * event and sees the ticket state produced by earlier triggers (ordered by position).
 */
export async function runTriggers(ticketId: number, event: "created" | "updated") {
  const triggers = await prisma.trigger.findMany({
    where: { active: true, event: { in: [event, "any"] } },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  });
  const fired: string[] = [];
  for (const trigger of triggers) {
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        requester: true,
        comments: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    if (!ticket) return fired;
    const ctx: Ctx = {
      status: ticket.status,
      priority: ticket.priority,
      type: ticket.type,
      channel: ticket.channel,
      subject: ticket.subject,
      tags: parseTags(ticket.tags),
      assigneeId: ticket.assigneeId ? String(ticket.assigneeId) : "",
      groupId: ticket.groupId ? String(ticket.groupId) : "",
      comment: ticket.comments[0]?.body ?? "",
      requester_email: ticket.requester.email,
      organizationId: ticket.organizationId ? String(ticket.organizationId) : "",
    };

    let conditions: TriggerCondition[] = [];
    let actions: TriggerAction[] = [];
    try {
      conditions = JSON.parse(trigger.conditions);
      actions = JSON.parse(trigger.actions);
    } catch {
      continue;
    }
    if (!conditions.every((c) => evaluateCondition(c, ctx))) continue;

    // Avoid re-applying a trigger that already ran on this ticket for this event type.
    const marker = `trigger:${trigger.id}:${event}`;
    const already = await prisma.ticketEvent.findFirst({ where: { ticketId, field: "trigger", toValue: marker } });
    if (already && event === "created") continue;

    const changes: TicketChanges = {};
    let tags = ctx.tags;
    for (const a of actions) {
      if (a.type === "set") {
        const v = a.field === "assigneeId" || a.field === "groupId" ? (a.value ? Number(a.value) : null) : String(a.value);
        (changes as Record<string, unknown>)[a.field] = v;
      } else if (a.type === "add_tags") {
        tags = [...tags, ...parseTags(a.value)];
        changes.tags = serializeTags(tags);
      } else if (a.type === "remove_tags") {
        const remove = new Set(parseTags(a.value));
        tags = tags.filter((t) => !remove.has(t));
        changes.tags = serializeTags(tags);
      }
    }
    const result = await applyChanges(ticket, changes, { actorId: null, source: `trigger:${trigger.title}` });

    for (const a of actions) {
      if (a.type === "internal_note" || a.type === "public_reply") {
        await prisma.comment.create({
          data: {
            ticketId,
            authorId: null,
            body: renderPlaceholders(a.value, { ticket: result.ticket, requester: ticket.requester }),
            public: a.type === "public_reply",
            via: "TRIGGER",
          },
        });
      }
    }
    await prisma.ticketEvent.create({ data: { ticketId, field: "trigger", toValue: marker, fromValue: trigger.title, source: "system" } });
    fired.push(trigger.title);
  }
  return fired;
}
