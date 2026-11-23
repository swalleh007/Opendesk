import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import { asyncHandler, HttpError, idParam, parse } from "../lib/http.js";
import { requireAuth, requireStaff } from "../lib/auth.js";
import { CHANNELS, isStaff, PRIORITIES, STATUSES, TYPES } from "../lib/constants.js";
import { addComment, applyChanges, canViewTicket, createTicket, renderPlaceholders, ticketInclude } from "../lib/tickets.js";
import { runTriggers } from "../lib/triggers.js";
import { parseTags, serializeTags } from "../lib/tags.js";

const router = Router();
router.use(requireAuth);

export interface ViewConditions {
  status?: string[];
  priority?: string[];
  type?: string[];
  assignee?: "me" | "unassigned" | number;
  groupId?: number;
  tag?: string;
  slaBreached?: boolean;
}

export function whereFromConditions(c: ViewConditions, userId: number): Prisma.TicketWhereInput {
  const where: Prisma.TicketWhereInput = {};
  const and: Prisma.TicketWhereInput[] = [];
  if (c.status?.length) where.status = { in: c.status };
  if (c.priority?.length) where.priority = { in: c.priority };
  if (c.type?.length) where.type = { in: c.type };
  if (c.assignee === "me") where.assigneeId = userId;
  else if (c.assignee === "unassigned") where.assigneeId = null;
  else if (typeof c.assignee === "number") where.assigneeId = c.assignee;
  if (c.groupId) where.groupId = c.groupId;
  if (c.tag) and.push({ OR: [{ tags: c.tag }, { tags: { startsWith: `${c.tag} ` } }, { tags: { endsWith: ` ${c.tag}` } }, { tags: { contains: ` ${c.tag} ` } }] });
  if (c.slaBreached) {
    const now = new Date();
    and.push({
      OR: [
        { firstRepliedAt: null, firstReplyDueAt: { lt: now }, status: { in: ["NEW", "OPEN"] } },
        { resolutionDueAt: { lt: now }, status: { in: ["NEW", "OPEN", "PENDING", "ON_HOLD"] } },
      ],
    });
  }
  if (and.length) where.AND = and;
  return where;
}

const listQuery = z.object({
  q: z.string().optional(),
  status: z.string().optional(),
  priority: z.string().optional(),
  type: z.string().optional(),
  assignee: z.string().optional(),
  groupId: z.coerce.number().optional(),
  requesterId: z.coerce.number().optional(),
  organizationId: z.coerce.number().optional(),
  tag: z.string().optional(),
  viewId: z.coerce.number().optional(),
  sort: z.enum(["updatedAt", "createdAt", "priority", "status", "id"]).default("updatedAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const q = parse(listQuery, req.query);
    const user = req.user!;
    let where: Prisma.TicketWhereInput = {};

    if (!isStaff(user.role)) {
      where.requesterId = user.id;
    } else {
      if (q.viewId) {
        const view = await prisma.view.findUnique({ where: { id: q.viewId } });
        if (!view) throw new HttpError(404, "View not found");
        where = whereFromConditions(JSON.parse(view.conditions), user.id);
      }
      const extra = whereFromConditions(
        {
          status: q.status?.split(",").filter(Boolean),
          priority: q.priority?.split(",").filter(Boolean),
          type: q.type?.split(",").filter(Boolean),
          assignee: q.assignee === "me" || q.assignee === "unassigned" ? q.assignee : q.assignee ? Number(q.assignee) : undefined,
          groupId: q.groupId,
          tag: q.tag?.toLowerCase(),
        },
        user.id,
      );
      where = { AND: [where, extra] };
      if (q.requesterId) where.requesterId = q.requesterId;
      if (q.organizationId) where.organizationId = q.organizationId;
    }

    if (q.q) {
      const term = q.q.trim();
      const asId = Number(term.replace(/^#/, ""));
      const or: Prisma.TicketWhereInput[] = [
        { subject: { contains: term } },
        { tags: { contains: term.toLowerCase() } },
        { comments: { some: { body: { contains: term }, ...(isStaff(user.role) ? {} : { public: true }) } } },
      ];
      if (isStaff(user.role)) {
        or.push({ requester: { OR: [{ name: { contains: term } }, { email: { contains: term } }] } });
      }
      if (Number.isInteger(asId) && asId > 0) or.push({ id: asId });
      where = { AND: [where, { OR: or }] };
    }

    const orderBy: Prisma.TicketOrderByWithRelationInput = { [q.sort]: q.order };
    const [total, tickets] = await Promise.all([
      prisma.ticket.count({ where }),
      prisma.ticket.findMany({
        where,
        include: ticketInclude,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    res.json({ tickets, total, page: q.page, pageSize: q.pageSize });
  }),
);

const createSchema = z.object({
  subject: z.string().min(1).max(250),
  body: z.string().min(1).max(50_000),
  priority: z.enum(PRIORITIES).optional(),
  type: z.enum(TYPES).optional(),
  status: z.enum(STATUSES).optional(),
  channel: z.enum(CHANNELS).optional(),
  assigneeId: z.number().int().positive().nullable().optional(),
  groupId: z.number().int().positive().nullable().optional(),
  tags: z.string().optional(),
  requesterId: z.number().int().positive().optional(),
  requester: z.object({ name: z.string().min(1), email: z.string().email() }).optional(),
});

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = parse(createSchema, req.body);
    const user = req.user!;
    let requesterId = user.id;

    if (isStaff(user.role)) {
      if (body.requesterId) requesterId = body.requesterId;
      else if (body.requester) {
        const email = body.requester.email.toLowerCase();
        const domain = email.split("@")[1];
        const org = await prisma.organization.findFirst({ where: { domain } });
        const r = await prisma.user.upsert({
          where: { email },
          update: {},
          create: { email, name: body.requester.name, role: "CUSTOMER", organizationId: org?.id },
        });
        requesterId = r.id;
      }
    }
    const staff = isStaff(user.role);
    const ticket = await createTicket({
      subject: body.subject,
      body: body.body,
      requesterId,
      priority: staff ? body.priority : (body.priority ?? "NORMAL"),
      type: body.type,
      status: staff ? body.status : undefined,
      channel: staff ? (body.channel ?? "AGENT") : "WEB",
      assigneeId: staff ? body.assigneeId : null,
      groupId: staff ? body.groupId : null,
      tags: staff ? body.tags : undefined,
      actor: user,
    });
    res.status(201).json({ ticket });
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const user = req.user!;
    const staff = isStaff(user.role);
    const ticket = await prisma.ticket.findUnique({
      where: { id },
      include: {
        ...ticketInclude,
        comments: {
          where: staff ? {} : { public: true },
          orderBy: { createdAt: "asc" },
          include: { author: { select: { id: true, name: true, email: true, role: true } } },
        },
        events: staff
          ? { orderBy: { createdAt: "asc" }, include: { actor: { select: { id: true, name: true } } } }
          : false,
      },
    });
    if (!ticket || !canViewTicket(user, ticket)) throw new HttpError(404, "Ticket not found");
    res.json({ ticket });
  }),
);

const updateSchema = z.object({
  subject: z.string().min(1).max(250).optional(),
  status: z.enum(STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  type: z.enum(TYPES).optional(),
  assigneeId: z.number().int().positive().nullable().optional(),
  groupId: z.number().int().positive().nullable().optional(),
  tags: z.string().optional(),
  requesterId: z.number().int().positive().optional(),
});

router.patch(
  "/:id",
  requireStaff,
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const body = parse(updateSchema, req.body);
    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket) throw new HttpError(404, "Ticket not found");
    if (body.assigneeId) await assertStaff(body.assigneeId);
    if (body.requesterId && body.requesterId !== ticket.requesterId) {
      const r = await prisma.user.findUniqueOrThrow({ where: { id: body.requesterId } });
      await prisma.ticket.update({ where: { id }, data: { requesterId: r.id, organizationId: r.organizationId } });
      await prisma.ticketEvent.create({
        data: { ticketId: id, actorId: req.user!.id, field: "requesterId", fromValue: String(ticket.requesterId), toValue: String(r.id) },
      });
    }
    const { requesterId: _r, ...changes } = body;
    const result = await applyChanges(ticket, changes, { actorId: req.user!.id });
    if (result.changed.length) await runTriggers(id, "updated");
    const fresh = await prisma.ticket.findUniqueOrThrow({ where: { id }, include: ticketInclude });
    res.json({ ticket: fresh });
  }),
);

async function assertStaff(userId: number) {
  const u = await prisma.user.findUnique({ where: { id: userId } });
  if (!u || !isStaff(u.role)) throw new HttpError(400, "Assignee must be an agent");
}

router.post(
  "/bulk",
  requireStaff,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        ids: z.array(z.number().int()).min(1).max(200),
        changes: updateSchema.omit({ requesterId: true, subject: true }).extend({ addTags: z.string().optional() }),
      }),
      req.body,
    );
    if (body.changes.assigneeId) await assertStaff(body.changes.assigneeId);
    const tickets = await prisma.ticket.findMany({ where: { id: { in: body.ids } } });
    const { addTags, ...changes } = body.changes;
    for (const t of tickets) {
      const c = { ...changes } as typeof changes;
      if (addTags) c.tags = serializeTags([...parseTags(t.tags), ...parseTags(addTags)]);
      const r = await applyChanges(t, c, { actorId: req.user!.id });
      if (r.changed.length) await runTriggers(t.id, "updated");
    }
    res.json({ updated: tickets.length });
  }),
);

router.post(
  "/:id/comments",
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const body = parse(
      z.object({
        body: z.string().min(1).max(50_000),
        public: z.boolean().default(true),
        changes: updateSchema.omit({ requesterId: true }).optional(),
      }),
      req.body,
    );
    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket || !canViewTicket(req.user!, ticket)) throw new HttpError(404, "Ticket not found");
    if (ticket.status === "CLOSED") throw new HttpError(400, "Closed tickets cannot be updated; please open a follow-up request");
    if (body.changes?.assigneeId) await assertStaff(body.changes.assigneeId);
    const comment = await addComment({ ticketId: id, author: req.user!, body: body.body, public: body.public, changes: body.changes });
    res.status(201).json({ comment });
  }),
);

router.post(
  "/:id/apply-macro",
  requireStaff,
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const { macroId } = parse(z.object({ macroId: z.number().int() }), req.body);
    const [ticket, macro] = await Promise.all([
      prisma.ticket.findUnique({ where: { id }, include: { requester: true } }),
      prisma.macro.findUnique({ where: { id: macroId } }),
    ]);
    if (!ticket) throw new HttpError(404, "Ticket not found");
    if (!macro) throw new HttpError(404, "Macro not found");
    const actions = JSON.parse(macro.actions) as {
      status?: string;
      priority?: string;
      type?: string;
      assigneeId?: number | "me" | null;
      groupId?: number | null;
      addTags?: string[];
      removeTags?: string[];
      public?: boolean;
    };
    const changes: Record<string, unknown> = {};
    for (const k of ["status", "priority", "type", "groupId"] as const) if (actions[k] !== undefined) changes[k] = actions[k];
    if (actions.assigneeId !== undefined) changes.assigneeId = actions.assigneeId === "me" ? req.user!.id : actions.assigneeId;
    if (actions.addTags?.length || actions.removeTags?.length) {
      const remove = new Set((actions.removeTags ?? []).map((t) => t.toLowerCase()));
      changes.tags = serializeTags([...parseTags(ticket.tags), ...(actions.addTags ?? [])].filter((t) => !remove.has(t)));
    }
    const body = macro.body ? renderPlaceholders(macro.body, { ticket, requester: ticket.requester, agent: req.user }) : "";
    res.json({ body, public: actions.public ?? true, changes });
  }),
);

router.post(
  "/:id/satisfaction",
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const body = parse(z.object({ rating: z.enum(["GOOD", "BAD"]), comment: z.string().max(2000).optional() }), req.body);
    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket || ticket.requesterId !== req.user!.id) throw new HttpError(404, "Ticket not found");
    if (!["SOLVED", "CLOSED"].includes(ticket.status)) throw new HttpError(400, "You can rate a request once it is solved");
    if (ticket.satisfaction) throw new HttpError(400, "You have already rated this request");
    const updated = await prisma.ticket.update({
      where: { id },
      data: { satisfaction: body.rating, satisfactionComment: body.comment ?? null },
    });
    await prisma.ticketEvent.create({
      data: { ticketId: id, actorId: req.user!.id, field: "satisfaction", fromValue: ticket.satisfaction, toValue: body.rating },
    });
    res.json({ ticket: updated });
  }),
);

router.delete(
  "/:id",
  requireStaff,
  asyncHandler(async (req, res) => {
    if (req.user!.role !== "ADMIN") throw new HttpError(403, "Only admins can delete tickets");
    await prisma.ticket.delete({ where: { id: idParam(req.params.id) } });
    res.status(204).end();
  }),
);

export default router;
