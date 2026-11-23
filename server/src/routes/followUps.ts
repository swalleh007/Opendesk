import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import { asyncHandler, HttpError, idParam, parse } from "../lib/http.js";
import { requireAuth, requireStaff } from "../lib/auth.js";
import { renderPlaceholders } from "../lib/tickets.js";

export const followUps = Router();

const include = {
  ticket: { select: { id: true, subject: true, status: true, requester: { select: { id: true, name: true, email: true } } } },
  creator: { select: { id: true, name: true } },
};

followUps.use(requireAuth);

followUps.get(
  "/",
  requireStaff,
  asyncHandler(async (req, res) => {
    const q = parse(z.object({ status: z.enum(["PENDING", "SENT", "CANCELLED"]).optional(), ticketId: z.coerce.number().int().positive().optional() }), req.query);
    const list = await prisma.followUp.findMany({
      where: { ...(q.status ? { status: q.status } : {}), ...(q.ticketId ? { ticketId: q.ticketId } : {}) },
      include,
      orderBy: [{ scheduledAt: "asc" }, { id: "asc" }],
    });
    res.json({ followUps: list });
  }),
);

followUps.post(
  "/",
  requireStaff,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        ticketId: z.number().int().positive(),
        title: z.string().min(1).max(200),
        message: z.string().min(1).max(20_000),
        scheduledAt: z.string().datetime(),
      }),
      req.body,
    );
    const scheduledAt = new Date(body.scheduledAt);
    if (scheduledAt.getTime() <= Date.now()) throw new HttpError(400, "Follow-up time must be in the future");
    const ticket = await prisma.ticket.findUnique({ where: { id: body.ticketId }, include: { requester: true } });
    if (!ticket) throw new HttpError(404, "Ticket not found");
    if (ticket.status === "CLOSED") throw new HttpError(400, "Cannot schedule a follow-up on a closed ticket");

    const followUp = await prisma.followUp.create({
      data: { ticketId: body.ticketId, creatorId: req.user!.id, title: body.title, message: body.message, scheduledAt },
      include,
    });
    res.status(201).json({ followUp });
  }),
);

followUps.patch(
  "/:id",
  requireStaff,
  asyncHandler(async (req, res) => {
    const body = parse(z.object({ status: z.enum(["PENDING", "CANCELLED"]).optional(), scheduledAt: z.string().datetime().optional(), title: z.string().min(1).max(200).optional(), message: z.string().min(1).max(20_000).optional() }), req.body);
    const id = idParam(req.params.id);
    const existing = await prisma.followUp.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, "Follow-up not found");
    if (existing.status === "SENT") throw new HttpError(400, "A sent follow-up cannot be changed");
    const scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : undefined;
    if (scheduledAt && scheduledAt.getTime() <= Date.now()) throw new HttpError(400, "Follow-up time must be in the future");

    const followUp = await prisma.followUp.update({
      where: { id },
      data: { ...body, ...(scheduledAt ? { scheduledAt } : {}) },
      include,
    });
    res.json({ followUp });
  }),
);

export async function processDueFollowUps() {
  const due = await prisma.followUp.findMany({
    where: { status: "PENDING", scheduledAt: { lte: new Date() } },
    include: { ticket: { include: { requester: true } }, creator: true },
  });

  let sent = 0;
  for (const followUp of due) {
    if (followUp.ticket.status === "CLOSED") {
      await prisma.followUp.update({ where: { id: followUp.id }, data: { status: "CANCELLED" } });
      continue;
    }
    await prisma.$transaction([
      prisma.comment.create({
        data: {
          ticketId: followUp.ticketId,
          authorId: followUp.creatorId,
          body: renderPlaceholders(followUp.message, {
            ticket: followUp.ticket,
            requester: followUp.ticket.requester,
            agent: followUp.creator,
          }),
          public: true,
          via: "WEB",
        },
      }),
      prisma.ticket.update({ where: { id: followUp.ticketId }, data: { updatedAt: new Date() } }),
      prisma.ticketEvent.create({
        data: { ticketId: followUp.ticketId, actorId: followUp.creatorId, field: "follow_up", fromValue: followUp.title, toValue: "sent", source: "automation" },
      }),
      prisma.followUp.update({
        where: { id: followUp.id },
        data: { status: "SENT", sentAt: new Date() },
      }),
    ]);
    sent++;
  }
  return sent;
}

followUps.post(
  "/process-due",
  requireStaff,
  asyncHandler(async (_req, res) => {
    res.json({ sent: await processDueFollowUps() });
  }),
);
