import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import { asyncHandler, HttpError, parse } from "../lib/http.js";
import { hashPassword, publicUser, requireAuth, signToken, verifyPassword } from "../lib/auth.js";

const router = Router();

router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const { email, password } = parse(z.object({ email: z.string().email(), password: z.string().min(1) }), req.body);
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user || !user.passwordHash || !user.active || !(await verifyPassword(password, user.passwordHash))) {
      throw new HttpError(401, "Invalid email or password");
    }
    res.json({ token: signToken(user), user: publicUser(user) });
  }),
);

router.post(
  "/register",
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({ name: z.string().min(1).max(100), email: z.string().email(), password: z.string().min(8).max(200) }),
      req.body,
    );
    const email = body.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing?.passwordHash) throw new HttpError(409, "An account with this email already exists");
    const passwordHash = await hashPassword(body.password);
    // Customers who emailed in before registering already have a password-less profile; claim it.
    const domain = email.split("@")[1];
    const org = await prisma.organization.findFirst({ where: { domain } });
    const user = existing
      ? await prisma.user.update({ where: { id: existing.id }, data: { name: body.name, passwordHash } })
      : await prisma.user.create({ data: { name: body.name, email, passwordHash, role: "CUSTOMER", organizationId: org?.id } });
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  }),
);

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.patch(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({ name: z.string().min(1).max(100).optional(), currentPassword: z.string().optional(), newPassword: z.string().min(8).optional() }),
      req.body,
    );
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    const data: { name?: string; passwordHash?: string } = {};
    if (body.name) data.name = body.name;
    if (body.newPassword) {
      if (!user.passwordHash || !body.currentPassword || !(await verifyPassword(body.currentPassword, user.passwordHash))) {
        throw new HttpError(400, "Current password is incorrect");
      }
      data.passwordHash = await hashPassword(body.newPassword);
    }
    const updated = await prisma.user.update({ where: { id: user.id }, data });
    res.json({ user: publicUser(updated) });
  }),
);

export default router;
