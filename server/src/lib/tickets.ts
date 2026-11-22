import type { Prisma, Ticket } from "@prisma/client";
import { prisma } from "./db.js";
import { parseTags, serializeTags } from "./tags.js";
import { runTriggers } from "./triggers.js";
import type { AuthUser } from "./auth.js";
import { isStaff } from "./constants.js";

export const ticketInclude = {
  requester: { select: { id: true, name: true, email: true, organizationId: true } },
  assignee: { select: { id: true, name: true, email: true } },
  group: { select: { id: true, name: true } },
  organization: { select: { id: true, name: true } },
} satisfies Prisma.TicketInclude;

export const TRACKED_FIELDS = ["subject", "status", "priority", "type", "assigneeId", "groupId", "tags"] as const;
export type TrackedField = (typeof TRACKED_FIELDS)[number];

export type TicketChanges = Partial<{
  subject: string;
  status: string;
  priority: string;
  type: string;
  assigneeId: number | null;
  groupId: number | null;
  tags: string;
}>;

export async function slaDueDates(priority: string, from: Date) {
  const policy = await prisma.slaPolicy.findUnique({ where: { priority } });
  if (!policy) return { firstReplyDueAt: null, resolutionDueAt: null };
  return {
    firstReplyDueAt: new Date(from.getTime() + policy.firstReplyMinutes * 60_000),
    resolutionDueAt: new Date(from.getTime() + policy.resolutionMinutes * 60_000),
  };
}

export function renderPlaceholders(
  text: string,
  ctx: { ticket: Pick<Ticket, "id" | "subject" | "status" | "priority">; requester?: { name: string; email: string } | null; agent?: { name: string } | null },
) {
  const values: Record<string, string> = {
    "ticket.id": String(ctx.ticket.id),
    "ticket.subject": ctx.ticket.subject,
    "ticket.status": ctx.ticket.status.toLowerCase(),
    "ticket.priority": ctx.ticket.priority.toLowerCase(),
    "requester.name": ctx.requester?.name ?? "there",
    "requester.first_name": (ctx.requester?.name ?? "there").split(" ")[0],
    "requester.email": ctx.requester?.email ?? "",
    "agent.name": ctx.agent?.name ?? "Support Team",
  };
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, key: string) => values[key] ?? m);
}

/** Applies field changes to a ticket, recording an audit event per changed field. */
export async function applyChanges(
  ticket: Ticket,
  changes: TicketChanges,
  opts: { actorId: number | null; source?: string },
): Promise<{ ticket: Ticket; changed: TrackedField[] }> {
  const data: Prisma.TicketUncheckedUpdateInput = {};
  const changed: TrackedField[] = [];
  const events: Prisma.TicketEventCreateManyInput[] = [];

  for (const field of TRACKED_FIELDS) {
    if (!(field in changes)) continue;
    let next = changes[field] as string | number | null | undefined;
    if (next === undefined) continue;
    if (field === "tags") next = serializeTags(parseTags(String(next)));
    const prev = ticket[field] as string | number | null;
    if (prev === next) continue;
    (data as Record<string, unknown>)[field] = next;
    changed.push(field);
    events.push({
      ticketId: ticket.id,
      actorId: opts.actorId,
      field,
      fromValue: prev === null || prev === undefined ? null : String(prev),
      toValue: next === null ? null : String(next),
      source: opts.source ?? "user",
    });
  }

  if (changed.includes("status")) {
    const status = changes.status!;
    if (status === "SOLVED" || status === "CLOSED") data.solvedAt = ticket.solvedAt ?? new Date();
    else data.solvedAt = null;
  }
  if (changed.includes("priority")) {
    Object.assign(data, await slaDueDates(changes.priority!, ticket.createdAt));
  }
  // An assigned NEW ticket automatically becomes OPEN.
  const assigning = changed.includes("assigneeId") && changes.assigneeId;
  if (assigning && ticket.status === "NEW" && !changed.includes("status")) {
    data.status = "OPEN";
    changed.push("status");
    events.push({ ticketId: ticket.id, actorId: opts.actorId, field: "status", fromValue: "NEW", toValue: "OPEN", source: opts.source ?? "user" });
  }

  if (!changed.length) return { ticket, changed };
  const [updated] = await prisma.$transaction([
    prisma.ticket.update({ where: { id: ticket.id }, data }),
    prisma.ticketEvent.createMany({ data: events }),
  ]);
  return { ticket: updated, changed };
}

export interface CreateTicketInput {
  subject: string;
  body: string;
  requesterId: number;
  priority?: string;
  type?: string;
  channel?: string;
  status?: string;
  assigneeId?: number | null;
  groupId?: number | null;
  tags?: string;
  actor: AuthUser | null;
}

export async function createTicket(input: CreateTicketInput) {
  const requester = await prisma.user.findUniqueOrThrow({ where: { id: input.requesterId } });
  const now = new Date();
  const priority = input.priority ?? "NORMAL";
  const due = await slaDueDates(priority, now);
  let status = input.status ?? "NEW";
  if (status === "NEW" && input.assigneeId) status = "OPEN";

  const ticket = await prisma.ticket.create({
    data: {
      subject: input.subject,
      priority,
      type: input.type ?? "QUESTION",
      channel: input.channel ?? "WEB",
      status,
      tags: serializeTags(parseTags(input.tags)),
      requesterId: requester.id,
      organizationId: requester.organizationId,
      assigneeId: input.assigneeId ?? null,
      groupId: input.groupId ?? null,
      createdAt: now,
      ...due,
      comments: {
        create: {
          body: input.body,
          public: true,
          // Agent-created tickets are authored by the agent on behalf of the requester.
          authorId: input.actor && isStaff(input.actor.role) ? input.actor.id : requester.id,
          via: input.channel ?? "WEB",
        },
      },
      events: {
        create: { field: "created", toValue: input.channel ?? "WEB", actorId: input.actor?.id ?? requester.id },
      },
    },
  });

  await runTriggers(ticket.id, "created");
  return prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id }, include: ticketInclude });
}

export interface AddCommentInput {
  ticketId: number;
  author: AuthUser;
  body: string;
  public: boolean;
  via?: string;
  changes?: TicketChanges;
}

export async function addComment(input: AddCommentInput) {
  const ticket = await prisma.ticket.findUniqueOrThrow({ where: { id: input.ticketId } });
  const staff = isStaff(input.author.role);
  const isPublic = staff ? input.public : true;

  const comment = await prisma.comment.create({
    data: { ticketId: ticket.id, authorId: input.author.id, body: input.body, public: isPublic, via: input.via ?? "WEB" },
  });

  const changes: TicketChanges = staff ? { ...(input.changes ?? {}) } : {};
  if (staff && isPublic && !ticket.firstRepliedAt) {
    await prisma.ticket.update({ where: { id: ticket.id }, data: { firstRepliedAt: new Date() } });
  }
  if (staff && isPublic && !changes.status && ticket.status === "NEW") changes.status = "OPEN";
  if (staff && isPublic && !changes.assigneeId && !ticket.assigneeId) changes.assigneeId = input.author.id;
  // A requester reply re-opens pending/solved tickets.
  if (!staff && ["PENDING", "SOLVED", "ON_HOLD"].includes(ticket.status)) changes.status = "OPEN";

  const fresh = await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
  await applyChanges(fresh, changes, { actorId: input.author.id });
  await prisma.ticket.update({ where: { id: ticket.id }, data: { updatedAt: new Date() } });
  await runTriggers(ticket.id, "updated");
  return comment;
}

export function canViewTicket(user: AuthUser, ticket: Pick<Ticket, "requesterId">) {
  return isStaff(user.role) || ticket.requesterId === user.id;
}
