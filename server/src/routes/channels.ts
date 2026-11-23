import { Router } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import { asyncHandler, HttpError, idParam, parse } from "../lib/http.js";
import { requireAdmin, requireStaff } from "../lib/auth.js";

export const channels = Router();
channels.use(requireStaff);

const types = ["WEBSITE", "APPLICATION", "WHATSAPP", "SMS", "EMAIL"] as const;
const json = (value: string) => {
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
};

channels.get(
  "/",
  asyncHandler(async (_req, res) => {
    const connections = await prisma.channelConnection.findMany({ orderBy: [{ type: "asc" }, { name: "asc" }] });
    res.json({ connections: connections.map((connection) => ({ ...connection, config: json(connection.config) })) });
  }),
);

channels.post(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        name: z.string().min(1).max(100),
        type: z.enum(types),
        enabled: z.boolean().optional(),
        config: z.record(z.string(), z.unknown()).optional(),
      }),
      req.body,
    );
    const config = body.config ?? {};
    if (body.type === "WEBSITE" || (body.type === "APPLICATION" && config.allowedOrigins !== undefined)) {
      const allowedOrigins = z.array(z.string().url()).min(1).parse(config.allowedOrigins);
      config.allowedOrigins = [...new Set(allowedOrigins.map((origin) => new URL(origin).origin))];
    }
    const connection = await prisma.channelConnection.create({
      data: {
        name: body.name,
        type: body.type,
        publicKey: body.type === "WEBSITE" || body.type === "APPLICATION" ? randomBytes(24).toString("base64url") : null,
        enabled: body.enabled ?? true,
        config: JSON.stringify(config),
      },
    });
    res.status(201).json({ connection: { ...connection, config: json(connection.config) } });
  }),
);

channels.patch(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        name: z.string().min(1).max(100).optional(),
        enabled: z.boolean().optional(),
        config: z.record(z.string(), z.unknown()).optional(),
      }),
      req.body,
    );
    const existing = await prisma.channelConnection.findUnique({ where: { id: idParam(req.params.id) } });
    if (!existing) throw new HttpError(404, "Channel connection not found");
    const config = body.config ? { ...json(existing.config), ...body.config } : undefined;
    if (config && (existing.type === "WEBSITE" || existing.type === "APPLICATION") && config.allowedOrigins !== undefined) {
      const allowedOrigins = z.array(z.string().url()).min(1).parse(config.allowedOrigins);
      config.allowedOrigins = [...new Set(allowedOrigins.map((origin) => new URL(origin).origin))];
    }
    const connection = await prisma.channelConnection.update({
      where: { id: idParam(req.params.id) },
      data: { ...(body.name ? { name: body.name } : {}), ...(body.enabled !== undefined ? { enabled: body.enabled } : {}), ...(config ? { config: JSON.stringify(config) } : {}) },
    });
    res.json({ connection: { ...connection, config: json(connection.config) } });
  }),
);

channels.delete(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    await prisma.channelConnection.delete({ where: { id: idParam(req.params.id) } });
    res.status(204).end();
  }),
);
