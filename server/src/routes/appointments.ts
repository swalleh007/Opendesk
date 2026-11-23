import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import { asyncHandler, HttpError, idParam, parse } from "../lib/http.js";
import { requireAuth } from "../lib/auth.js";
import { isStaff } from "../lib/constants.js";

export const appointments = Router();

const appointmentInclude = {
  requester: { select: { id: true, name: true, email: true } },
  agent: { select: { id: true, name: true, email: true } },
  ticket: { select: { id: true, subject: true, status: true } },
};

const statuses = ["CONFIRMED", "COMPLETED", "CANCELLED"] as const;

appointments.get(
  "/agents",
  requireAuth,
  asyncHandler(async (_req, res) => {
    const agents = await prisma.user.findMany({
      where: { role: { in: ["ADMIN", "AGENT"] }, active: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    res.json({ agents });
  }),
);

appointments.get(
  "/availability",
  requireAuth,
  asyncHandler(async (req, res) => {
    const query = parse(
      z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), agentId: z.coerce.number().int().positive().optional() }),
      req.query,
    );
    const date = new Date(`${query.date}T00:00:00`);
    if (Number.isNaN(date.getTime())) throw new HttpError(400, "Invalid date");
    if (date.getDay() === 0 || date.getDay() === 6) return res.json({ slots: [] });

    const dayStart = new Date(date);
    dayStart.setHours(9, 0, 0, 0);
    const dayEnd = new Date(date);
    dayEnd.setHours(17, 0, 0, 0);

    const existing = await prisma.appointment.findMany({
      where: {
        status: { not: "CANCELLED" },
        startAt: { lt: dayEnd },
        endAt: { gt: dayStart },
        ...(query.agentId ? { agentId: query.agentId } : {}),
      },
      select: { startAt: true, endAt: true },
    });

    const slots: string[] = [];
    for (let time = new Date(dayStart); time < dayEnd; time = new Date(time.getTime() + 30 * 60_000)) {
      const end = new Date(time.getTime() + 30 * 60_000);
      const busy = existing.some((a) => a.startAt < end && a.endAt > time);
      if (!busy && end <= dayEnd && end.getTime() > Date.now()) slots.push(time.toISOString());
    }
    res.json({ slots });
  }),
);

appointments.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        title: z.string().min(1).max(200),
        description: z.string().max(5000).optional(),
        startAt: z.string().datetime(),
        agentId: z.number().int().positive().optional(),
      }),
      req.body,
    );
    const startAt = new Date(body.startAt);
    const endAt = new Date(startAt.getTime() + 30 * 60_000);
    if (startAt.getTime() <= Date.now()) throw new HttpError(400, "Appointment must be in the future");
    if (startAt.getDay() === 0 || startAt.getDay() === 6) throw new HttpError(400, "Appointments are unavailable on weekends");
    if (startAt.getHours() < 9 || endAt.getHours() > 17 || (endAt.getHours() === 17 && endAt.getMinutes() > 0)) {
      throw new HttpError(400, "Appointments must be between 9:00 AM and 5:00 PM");
    }

    const conflict = await prisma.appointment.findFirst({
      where: {
        status: { not: "CANCELLED" },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
        ...(body.agentId ? { agentId: body.agentId } : {}),
      },
    });
    if (conflict) throw new HttpError(409, "That time is already booked");

    if (body.agentId) {
      const agent = await prisma.user.findFirst({ where: { id: body.agentId, role: { in: ["ADMIN", "AGENT"] }, active: true } });
      if (!agent) throw new HttpError(400, "Selected agent is not available");
    }

    const appointment = await prisma.$transaction(async (tx) => {
      const ticket = await tx.ticket.create({
        data: {
          subject: body.title,
          type: "TASK",
          channel: "WEB",
          requesterId: req.user!.id,
          assigneeId: body.agentId ?? null,
          status: "NEW",
        },
      });
      await tx.comment.create({
        data: { ticketId: ticket.id, authorId: req.user!.id, body: body.description ?? "Appointment request", public: true, via: "WEB" },
      });
      return tx.appointment.create({
        data: {
          requesterId: req.user!.id,
          agentId: body.agentId,
          ticketId: ticket.id,
          title: body.title,
          description: body.description,
          startAt,
          endAt,
        },
        include: appointmentInclude,
      });
    });
    res.status(201).json({ appointment });
  }),
);

appointments.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const q = parse(
      z.object({ from: z.string().datetime().optional(), to: z.string().datetime().optional(), status: z.enum(statuses).optional() }),
      req.query,
    );
    const user = req.user!;
    const list = await prisma.appointment.findMany({
      where: {
        ...(isStaff(user.role) ? {} : { requesterId: user.id }),
        ...(q.status ? { status: q.status } : {}),
        ...(q.from || q.to
          ? { startAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } }
          : {}),
      },
      include: appointmentInclude,
      orderBy: { startAt: "asc" },
    });
    res.json({ appointments: list });
  }),
);

appointments.patch(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = parse(z.object({ status: z.enum(statuses), agentId: z.number().int().positive().nullable().optional() }), req.body);
    const id = idParam(req.params.id);
    const existing = await prisma.appointment.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, "Appointment not found");
    if (!isStaff(req.user!.role) && existing.requesterId !== req.user!.id) throw new HttpError(403, "Cannot update this appointment");
    if (!isStaff(req.user!.role) && body.status !== "CANCELLED") throw new HttpError(403, "Only staff can change appointment status");

    const appointment = await prisma.appointment.update({
      where: { id },
      data: { status: body.status, ...(body.agentId !== undefined ? { agentId: body.agentId } : {}) },
      include: appointmentInclude,
    });
    if (body.status === "CANCELLED" && appointment.ticketId) {
      await prisma.ticket.update({ where: { id: appointment.ticketId }, data: { status: "CLOSED" } });
    }
    res.json({ appointment });
  }),
);
