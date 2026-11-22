import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { prisma } from "./db.js";
import { isStaff } from "./constants.js";

const JWT_SECRET = () => process.env.JWT_SECRET || "opendesk-dev-secret";

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: string;
  organizationId: number | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const hashPassword = (pw: string) => bcrypt.hash(pw, 10);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

export function signToken(user: { id: number }) {
  return jwt.sign({ sub: user.id }, JWT_SECRET(), { expiresIn: "7d" });
}

export function publicUser(u: AuthUser & Record<string, unknown>): AuthUser {
  return { id: u.id, name: u.name, email: u.email, role: u.role, organizationId: u.organizationId ?? null };
}

export async function attachUser(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  if (!token) return next();
  try {
    const payload = jwt.verify(token, JWT_SECRET()) as unknown as { sub: number };
    const user = await prisma.user.findUnique({ where: { id: Number(payload.sub) } });
    if (user && user.active) req.user = publicUser(user);
  } catch {
    // invalid token -> anonymous
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: "Authentication required" });
  next();
}

export function requireStaff(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: "Authentication required" });
  if (!isStaff(req.user.role)) return res.status(403).json({ error: "Agent access required" });
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: "Authentication required" });
  if (req.user.role !== "ADMIN") return res.status(403).json({ error: "Admin access required" });
  next();
}
