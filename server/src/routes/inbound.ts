import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import { asyncHandler, HttpError, parse } from "../lib/http.js";
import { addComment, createTicket } from "../lib/tickets.js";
import { publicUser } from "../lib/auth.js";
import { isStaff } from "../lib/constants.js";

/**
 * Email channel: point your mail provider's inbound webhook (Postmark, SendGrid,
 * Mailgun, ...) at POST /api/inbound/email with a normalized JSON body.
 * Replies whose subject contains "[#123]" are threaded onto ticket 123.
 */
const router = Router();

router.post(
  "/email",
  asyncHandler(async (req, res) => {
    const expected = process.env.INBOUND_EMAIL_TOKEN;
    if (!expected || req.header("x-inbound-token") !== expected) throw new HttpError(401, "Invalid inbound token");
    const body = parse(
      z.object({
        from: z.string().email(),
        name: z.string().max(100).optional(),
        subject: z.string().max(250).default("(no subject)"),
        text: z.string().min(1).max(100_000),
      }),
      req.body,
    );
    const email = body.from.toLowerCase();
    const domain = email.split("@")[1];
    const org = await prisma.organization.findFirst({ where: { domain } });
    const sender = await prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, name: body.name || email.split("@")[0], role: "CUSTOMER", organizationId: org?.id },
    });

    const match = body.subject.match(/\[#(\d+)\]/);
    if (match) {
      const ticket = await prisma.ticket.findUnique({ where: { id: Number(match[1]) } });
      const allowed = ticket && (ticket.requesterId === sender.id || isStaff(sender.role));
      if (ticket && allowed && ticket.status !== "CLOSED") {
        const comment = await addComment({ ticketId: ticket.id, author: publicUser(sender), body: body.text, public: true, via: "EMAIL" });
        return res.status(200).json({ ticketId: ticket.id, commentId: comment.id, threaded: true });
      }
    }
    const ticket = await createTicket({
      subject: body.subject.replace(/\[#\d+\]/g, "").trim() || "(no subject)",
      body: body.text,
      requesterId: sender.id,
      channel: "EMAIL",
      actor: publicUser(sender),
    });
    res.status(201).json({ ticketId: ticket.id, threaded: false });
  }),
);

export default router;
