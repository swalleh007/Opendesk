import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import { asyncHandler, idParam, parse } from "../lib/http.js";
import { requireAdmin, requireStaff } from "../lib/auth.js";
import { PRIORITIES, STATUSES, TYPES } from "../lib/constants.js";
import { whereFromConditions } from "./tickets.js";

const json = <T>(s: string, fallback: T): T => {
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
};

/* ----------------------------- Macros ----------------------------- */
export const macros = Router();
macros.use(requireStaff);

const macroActions = z.object({
  status: z.enum(STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  type: z.enum(TYPES).optional(),
  assigneeId: z.union([z.number().int(), z.literal("me"), z.null()]).optional(),
  groupId: z.number().int().nullable().optional(),
  addTags: z.array(z.string()).optional(),
  removeTags: z.array(z.string()).optional(),
  public: z.boolean().optional(),
});
const macroBody = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(1000).nullable().optional(),
  body: z.string().max(20_000).nullable().optional(),
  actions: macroActions.default({}),
  active: z.boolean().optional(),
});
const serializeMacro = <T extends { actions: string }>(m: T) => ({ ...m, actions: json(m.actions, {}) });

macros.get(
  "/",
  asyncHandler(async (req, res) => {
    const list = await prisma.macro.findMany({
      where: req.query.all ? {} : { active: true },
      orderBy: { title: "asc" },
      include: { createdBy: { select: { id: true, name: true } } },
    });
    res.json({ macros: list.map(serializeMacro) });
  }),
);
macros.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = parse(macroBody, req.body);
    const macro = await prisma.macro.create({ data: { ...body, actions: JSON.stringify(body.actions), createdById: req.user!.id } });
    res.status(201).json({ macro: serializeMacro(macro) });
  }),
);
macros.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const body = parse(macroBody.partial(), req.body);
    const macro = await prisma.macro.update({
      where: { id: idParam(req.params.id) },
      data: { ...body, actions: body.actions ? JSON.stringify(body.actions) : undefined },
    });
    res.json({ macro: serializeMacro(macro) });
  }),
);
macros.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    await prisma.macro.delete({ where: { id: idParam(req.params.id) } });
    res.status(204).end();
  }),
);

/* ------------------------------ Views ----------------------------- */
export const views = Router();
views.use(requireStaff);

const viewBody = z.object({
  title: z.string().min(1).max(100),
  conditions: z
    .object({
      status: z.array(z.enum(STATUSES)).optional(),
      priority: z.array(z.enum(PRIORITIES)).optional(),
      type: z.array(z.enum(TYPES)).optional(),
      assignee: z.union([z.literal("me"), z.literal("unassigned"), z.number().int()]).optional(),
      groupId: z.number().int().optional(),
      tag: z.string().optional(),
      slaBreached: z.boolean().optional(),
    })
    .default({}),
  position: z.number().int().optional(),
  active: z.boolean().optional(),
});

views.get(
  "/",
  asyncHandler(async (req, res) => {
    const list = await prisma.view.findMany({ where: req.query.all ? {} : { active: true }, orderBy: [{ position: "asc" }, { id: "asc" }] });
    const withCounts = await Promise.all(
      list.map(async (v) => {
        const conditions = json(v.conditions, {});
        const count = await prisma.ticket.count({ where: whereFromConditions(conditions, req.user!.id) });
        return { ...v, conditions, count };
      }),
    );
    res.json({ views: withCounts });
  }),
);
views.post(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = parse(viewBody, req.body);
    const view = await prisma.view.create({ data: { ...body, conditions: JSON.stringify(body.conditions) } });
    res.status(201).json({ view: { ...view, conditions: body.conditions } });
  }),
);
views.patch(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = parse(viewBody.partial(), req.body);
    const view = await prisma.view.update({
      where: { id: idParam(req.params.id) },
      data: { ...body, conditions: body.conditions ? JSON.stringify(body.conditions) : undefined },
    });
    res.json({ view: { ...view, conditions: json(view.conditions, {}) } });
  }),
);
views.delete(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    await prisma.view.delete({ where: { id: idParam(req.params.id) } });
    res.status(204).end();
  }),
);

/* ---------------------------- Triggers ---------------------------- */
export const triggers = Router();
triggers.use(requireAdmin);

const triggerBody = z.object({
  title: z.string().min(1).max(200),
  active: z.boolean().optional(),
  position: z.number().int().optional(),
  event: z.enum(["created", "updated", "any"]).default("created"),
  conditions: z
    .array(
      z.object({
        field: z.enum(["status", "priority", "type", "channel", "subject", "tags", "assigneeId", "groupId", "comment", "requester_email", "organizationId"]),
        operator: z.enum(["is", "is_not", "contains", "not_contains"]),
        value: z.string(),
      }),
    )
    .default([]),
  actions: z
    .array(
      z.discriminatedUnion("type", [
        z.object({ type: z.literal("set"), field: z.enum(["status", "priority", "type", "assigneeId", "groupId"]), value: z.union([z.string(), z.number(), z.null()]) }),
        z.object({ type: z.literal("add_tags"), value: z.string() }),
        z.object({ type: z.literal("remove_tags"), value: z.string() }),
        z.object({ type: z.literal("internal_note"), value: z.string().min(1) }),
        z.object({ type: z.literal("public_reply"), value: z.string().min(1) }),
      ]),
    )
    .min(1),
});
const serializeTrigger = <T extends { conditions: string; actions: string }>(t: T) => ({
  ...t,
  conditions: json(t.conditions, []),
  actions: json(t.actions, []),
});

triggers.get(
  "/",
  asyncHandler(async (_req, res) => {
    const list = await prisma.trigger.findMany({ orderBy: [{ position: "asc" }, { id: "asc" }] });
    res.json({ triggers: list.map(serializeTrigger) });
  }),
);
triggers.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = parse(triggerBody, req.body);
    const trigger = await prisma.trigger.create({
      data: { ...body, conditions: JSON.stringify(body.conditions), actions: JSON.stringify(body.actions) },
    });
    res.status(201).json({ trigger: serializeTrigger(trigger) });
  }),
);
triggers.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const body = parse(triggerBody.partial(), req.body);
    const trigger = await prisma.trigger.update({
      where: { id: idParam(req.params.id) },
      data: {
        ...body,
        conditions: body.conditions ? JSON.stringify(body.conditions) : undefined,
        actions: body.actions ? JSON.stringify(body.actions) : undefined,
      },
    });
    res.json({ trigger: serializeTrigger(trigger) });
  }),
);
triggers.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    await prisma.trigger.delete({ where: { id: idParam(req.params.id) } });
    res.status(204).end();
  }),
);

/* ------------------------------- SLA ------------------------------ */
export const sla = Router();
sla.use(requireStaff);

sla.get(
  "/",
  asyncHandler(async (_req, res) => {
    const policies = await prisma.slaPolicy.findMany();
    const order = PRIORITIES as readonly string[];
    policies.sort((a, b) => order.indexOf(a.priority) - order.indexOf(b.priority));
    res.json({ policies });
  }),
);
sla.put(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        policies: z.array(
          z.object({
            priority: z.enum(PRIORITIES),
            firstReplyMinutes: z.number().int().min(1),
            resolutionMinutes: z.number().int().min(1),
          }),
        ),
      }),
      req.body,
    );
    for (const p of body.policies) {
      await prisma.slaPolicy.upsert({ where: { priority: p.priority }, update: p, create: p });
    }
    res.json({ policies: await prisma.slaPolicy.findMany() });
  }),
);

/* ----------------------------- Settings --------------------------- */
export const settings = Router();
const DEFAULT_SETTINGS = {
  helpdeskName: "Opendesk",
  brandColor: "#0f766e",
  supportEmail: "support@opendesk.local",
  helpCenterTitle: "How can we help?",
  helpCenterDescription: "Search our knowledge base or browse categories below.",
  timeZone: "UTC",
  customerLanguage: "English",
  allowPublicRequests: "true",
  aiAgentEnabled: "false",
  aiAgentInstructions: "",
};
export type Settings = typeof DEFAULT_SETTINGS;

export async function getSettings(): Promise<Settings> {
  const rows = await prisma.setting.findMany();
  const out = { ...DEFAULT_SETTINGS } as Record<string, string>;
  for (const r of rows) out[r.key] = r.value;
  return out as Settings;
}

settings.get(
  "/",
  asyncHandler(async (req, res) => {
    const values = await getSettings();
    if (req.user?.role !== "ADMIN") {
      const { aiAgentInstructions: _privateInstructions, ...publicSettings } = values;
      res.json({ settings: publicSettings });
      return;
    }
    res.json({ settings: values });
  }),
);
settings.put(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        helpdeskName: z.string().min(1).max(100).optional(),
        brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        supportEmail: z.string().email().optional(),
        helpCenterTitle: z.string().min(1).max(200).optional(),
        helpCenterDescription: z.string().min(1).max(500).optional(),
        timeZone: z.string().min(1).max(100).optional(),
        customerLanguage: z.string().min(1).max(100).optional(),
        allowPublicRequests: z.enum(["true", "false"]).optional(),
        aiAgentEnabled: z.enum(["true", "false"]).optional(),
        aiAgentInstructions: z.string().max(10_000).optional(),
      }),
      req.body,
    );
    for (const [key, value] of Object.entries(body)) {
      if (value !== undefined) await prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
    }
    res.json({ settings: await getSettings() });
  }),
);
