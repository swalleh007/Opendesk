import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import { asyncHandler, HttpError, idParam, parse } from "../lib/http.js";
import { hashPassword, requireAdmin, requireStaff } from "../lib/auth.js";
import { ROLES } from "../lib/constants.js";
import { ticketInclude } from "../lib/tickets.js";

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  phone: true,
  notes: true,
  active: true,
  organizationId: true,
  organization: { select: { id: true, name: true } },
  createdAt: true,
} satisfies Prisma.UserSelect;

/* ----------------------------- Users ----------------------------- */
export const users = Router();
users.use(requireStaff);

users.get(
  "/",
  asyncHandler(async (req, res) => {
    const q = parse(
      z.object({
        q: z.string().optional(),
        role: z.string().optional(),
        organizationId: z.coerce.number().optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(200).default(50),
      }),
      req.query,
    );
    const where: Prisma.UserWhereInput = {};
    if (q.role === "staff") where.role = { in: ["ADMIN", "AGENT"] };
    else if (q.role) where.role = q.role;
    if (q.organizationId) where.organizationId = q.organizationId;
    if (q.q) where.OR = [{ name: { contains: q.q } }, { email: { contains: q.q } }];
    const [total, list] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        select: { ...userSelect, _count: { select: { requestedTickets: true, assignedTickets: true } } },
        orderBy: { name: "asc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    res.json({ users: list, total });
  }),
);

const userBody = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email(),
  role: z.enum(ROLES).default("CUSTOMER"),
  phone: z.string().max(50).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
  organizationId: z.number().int().nullable().optional(),
  password: z.string().min(8).optional(),
  active: z.boolean().optional(),
  groupIds: z.array(z.number().int()).optional(),
});

users.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = parse(userBody, req.body);
    if (body.role !== "CUSTOMER" && req.user!.role !== "ADMIN") throw new HttpError(403, "Only admins can add agents");
    const { password, groupIds, ...rest } = body;
    const user = await prisma.user.create({
      data: {
        ...rest,
        email: rest.email.toLowerCase(),
        passwordHash: password ? await hashPassword(password) : null,
        groups: groupIds?.length ? { create: groupIds.map((groupId) => ({ groupId })) } : undefined,
      },
      select: userSelect,
    });
    res.status(201).json({ user });
  }),
);

users.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const user = await prisma.user.findUnique({
      where: { id },
      select: { ...userSelect, groups: { select: { group: { select: { id: true, name: true } } } } },
    });
    if (!user) throw new HttpError(404, "User not found");
    const tickets = await prisma.ticket.findMany({
      where: { OR: [{ requesterId: id }, { assigneeId: id }] },
      include: ticketInclude,
      orderBy: { updatedAt: "desc" },
      take: 50,
    });
    res.json({ user, tickets });
  }),
);

users.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const body = parse(userBody.partial(), req.body);
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) throw new HttpError(404, "User not found");
    const admin = req.user!.role === "ADMIN";
    if (!admin && (target.role !== "CUSTOMER" || (body.role && body.role !== "CUSTOMER") || body.password)) {
      throw new HttpError(403, "Only admins can modify agents, roles or passwords");
    }
    if (id === req.user!.id && body.role && body.role !== "ADMIN" && target.role === "ADMIN") {
      throw new HttpError(400, "You cannot demote yourself");
    }
    const { password, groupIds, ...rest } = body;
    const data: Prisma.UserUncheckedUpdateInput = { ...rest };
    if (rest.email) data.email = rest.email.toLowerCase();
    if (password) data.passwordHash = await hashPassword(password);
    const user = await prisma.$transaction(async (tx) => {
      if (groupIds) {
        await tx.groupMember.deleteMany({ where: { userId: id } });
        if (groupIds.length) await tx.groupMember.createMany({ data: groupIds.map((groupId) => ({ groupId, userId: id })) });
      }
      return tx.user.update({ where: { id }, data, select: userSelect });
    });
    res.json({ user });
  }),
);

users.delete(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    if (id === req.user!.id) throw new HttpError(400, "You cannot delete yourself");
    await prisma.user.delete({ where: { id } });
    res.status(204).end();
  }),
);

/* -------------------------- Organizations ------------------------- */
export const organizations = Router();
organizations.use(requireStaff);

const orgBody = z.object({
  name: z.string().min(1).max(200),
  domain: z.string().max(200).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
});

organizations.get(
  "/",
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const list = await prisma.organization.findMany({
      where: q ? { OR: [{ name: { contains: q } }, { domain: { contains: q } }] } : {},
      include: { _count: { select: { users: true, tickets: true } } },
      orderBy: { name: "asc" },
    });
    res.json({ organizations: list });
  }),
);

organizations.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = parse(orgBody, req.body);
    const organization = await prisma.organization.create({ data: { ...body, domain: body.domain?.toLowerCase() || null } });
    if (organization.domain) {
      await prisma.user.updateMany({
        where: { organizationId: null, role: "CUSTOMER", email: { endsWith: `@${organization.domain}` } },
        data: { organizationId: organization.id },
      });
    }
    res.status(201).json({ organization });
  }),
);

organizations.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const organization = await prisma.organization.findUnique({
      where: { id },
      include: { users: { select: userSelect, orderBy: { name: "asc" } } },
    });
    if (!organization) throw new HttpError(404, "Organization not found");
    const tickets = await prisma.ticket.findMany({ where: { organizationId: id }, include: ticketInclude, orderBy: { updatedAt: "desc" }, take: 50 });
    res.json({ organization, tickets });
  }),
);

organizations.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const body = parse(orgBody.partial(), req.body);
    const id = idParam(req.params.id);
    const data = {
      ...body,
      ...(body.domain !== undefined ? { domain: body.domain?.toLowerCase() || null } : {}),
    };
    const organization = await prisma.organization.update({ where: { id }, data });
    if (organization.domain) {
      await prisma.user.updateMany({
        where: { organizationId: null, role: "CUSTOMER", email: { endsWith: `@${organization.domain}` } },
        data: { organizationId: organization.id },
      });
    }
    res.json({ organization });
  }),
);

organizations.delete(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    await prisma.organization.delete({ where: { id: idParam(req.params.id) } });
    res.status(204).end();
  }),
);

/* ----------------------------- Groups ----------------------------- */
export const groups = Router();
groups.use(requireStaff);

groups.get(
  "/",
  asyncHandler(async (_req, res) => {
    const list = await prisma.group.findMany({
      include: { members: { include: { user: { select: { id: true, name: true, email: true } } } }, _count: { select: { tickets: true } } },
      orderBy: { name: "asc" },
    });
    res.json({ groups: list });
  }),
);

const groupBody = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(1000).nullable().optional(),
  memberIds: z.array(z.number().int()).optional(),
});

groups.post(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { memberIds, ...body } = parse(groupBody, req.body);
    const group = await prisma.group.create({
      data: { ...body, members: memberIds?.length ? { create: memberIds.map((userId) => ({ userId })) } : undefined },
    });
    res.status(201).json({ group });
  }),
);

groups.patch(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const { memberIds, ...body } = parse(groupBody.partial(), req.body);
    const group = await prisma.$transaction(async (tx) => {
      if (memberIds) {
        await tx.groupMember.deleteMany({ where: { groupId: id } });
        if (memberIds.length) await tx.groupMember.createMany({ data: memberIds.map((userId) => ({ userId, groupId: id })) });
      }
      return tx.group.update({ where: { id }, data: body });
    });
    res.json({ group });
  }),
);

groups.delete(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    await prisma.group.delete({ where: { id: idParam(req.params.id) } });
    res.status(204).end();
  }),
);
