import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import { asyncHandler, HttpError, parse } from "../lib/http.js";
import { addComment, createTicket } from "../lib/tickets.js";
import { publicUser } from "../lib/auth.js";
import { isStaff } from "../lib/constants.js";
import { getSettings } from "./config.js";

/**
 * Email channel: point your mail provider's inbound webhook (Postmark, SendGrid,
 * Mailgun, ...) at POST /api/inbound/email with a normalized JSON body.
 * Replies whose subject contains "[#123]" are threaded onto ticket 123.
 */
const router = Router();

const normalizedChannel = (type: "WHATSAPP" | "SMS" | "APPLICATION" | "WEBSITE") => type;

async function ingestChannelMessage(input: {
  type: "WHATSAPP" | "SMS" | "APPLICATION" | "WEBSITE";
  externalId: string;
  name?: string;
  email?: string;
  phone?: string;
  subject: string;
  text: string;
  conversationId?: string;
}) {
  const email = input.email?.toLowerCase() || `${input.externalId.replace(/[^a-zA-Z0-9]/g, "")}@${input.type.toLowerCase()}.local`;
  const domain = email.split("@")[1];
  const organization = await prisma.organization.findFirst({ where: { domain } });
  const sender = await prisma.user.upsert({
    where: { email },
    update: { ...(input.name ? { name: input.name } : {}), ...(input.phone ? { phone: input.phone } : {}) },
    create: {
      email,
      name: input.name || input.phone || input.externalId,
      phone: input.phone,
      role: "CUSTOMER",
      organizationId: organization?.id,
    },
  });

  if (input.conversationId) {
    const existing = await prisma.ticket.findFirst({
      where: { requesterId: sender.id, status: { notIn: ["CLOSED"] }, tags: { contains: `conversation:${input.conversationId}` } },
    });
    if (existing) {
      const comment = await addComment({ ticketId: existing.id, author: publicUser(sender), body: input.text, public: true, via: input.type });
      return { ticketId: existing.id, commentId: comment.id, threaded: true };
    }
  }

  const ticket = await createTicket({
    subject: input.subject,
    body: input.text,
    requesterId: sender.id,
    channel: normalizedChannel(input.type),
    tags: input.conversationId ? `conversation:${input.conversationId}` : undefined,
    actor: publicUser(sender),
  });
  return { ticketId: ticket.id, threaded: false };
}

const channelHeaders = (req: import("express").Request) =>
  req.header("x-inbound-token") === (process.env.INBOUND_CHANNEL_TOKEN || process.env.INBOUND_EMAIL_TOKEN);

const widgetAttempts = new Map<string, number[]>();

async function findEmbeddableConnection(publicKey: string, origin: string | undefined) {
  const connection = await prisma.channelConnection.findFirst({ where: { publicKey } });
  if (!connection || !["WEBSITE", "APPLICATION"].includes(connection.type) || !connection.enabled) throw new HttpError(404, "Embedded support widget not found");
  if (!origin) throw new HttpError(403, "Website origin required");
  let normalizedOrigin: string;
  try {
    normalizedOrigin = new URL(origin).origin;
  } catch {
    throw new HttpError(403, "Invalid website origin");
  }
  const config = JSON.parse(connection.config) as { allowedOrigins?: string[] };
  if (!config.allowedOrigins?.includes(normalizedOrigin)) throw new HttpError(403, "Website origin is not allowed");
  return connection;
}

router.get(
  ["/widget.js", "/application.js"],
  (_req, res) => {
    res.type("application/javascript").send(`
(function () {
  var script = document.currentScript;
  if (!script) return;
  var key = script.getAttribute("data-key");
  if (!key) return;
  var api = new URL(script.src).origin + "/api/inbound";
  var button = document.createElement("button");
  button.type = "button";
  button.textContent = "Contact support";
  button.setAttribute("aria-label", "Contact support");
  button.style.cssText = "position:fixed;right:24px;bottom:24px;z-index:2147483000;border:0;border-radius:999px;background:#007a3d;color:#fff;padding:14px 20px;font:600 14px system-ui;box-shadow:0 4px 16px #0003;cursor:pointer";
  var panel = document.createElement("div");
  panel.style.cssText = "display:none;position:fixed;right:24px;bottom:86px;z-index:2147483000;width:min(360px,calc(100vw - 32px));box-sizing:border-box;padding:20px;border:1px solid #d8dee3;border-radius:12px;background:#fff;color:#172b4d;font:14px system-ui;box-shadow:0 12px 40px #0003";
  panel.innerHTML = '<div style="font-size:18px;font-weight:700;margin-bottom:4px">How can we help?</div><p data-intro style="color:#5e6c84;margin:0 0 16px">Send us a message and our team will follow up.</p><div data-thread aria-live="polite" style="max-height:220px;overflow:auto"></div><form><div data-identity><label style="display:block;margin:10px 0 4px">Name</label><input name="name" required maxlength="100" style="box-sizing:border-box;width:100%;padding:10px;border:1px solid #c1c7d0;border-radius:6px"><label style="display:block;margin:10px 0 4px">Email</label><input name="email" type="email" required maxlength="254" style="box-sizing:border-box;width:100%;padding:10px;border:1px solid #c1c7d0;border-radius:6px"><label style="display:block;margin:10px 0 4px">Subject</label><input name="subject" required maxlength="250" style="box-sizing:border-box;width:100%;padding:10px;border:1px solid #c1c7d0;border-radius:6px"></div><label style="display:block;margin:10px 0 4px">Message</label><textarea name="text" required maxlength="4000" rows="4" style="box-sizing:border-box;width:100%;padding:10px;border:1px solid #c1c7d0;border-radius:6px;resize:vertical"></textarea><div role="status" style="margin-top:8px;color:#5e6c84"></div><button type="submit" style="margin-top:12px;width:100%;border:0;border-radius:6px;background:#007a3d;color:white;padding:11px;font-weight:600;cursor:pointer">Send message</button></form>';
  button.addEventListener("click", function () { panel.style.display = panel.style.display === "block" ? "none" : "block"; });
  var aiEnabled = false;
  var conversationId = sessionStorage.getItem("opendesk-chat-" + key);
  if (!conversationId) {
    conversationId = crypto.randomUUID();
    sessionStorage.setItem("opendesk-chat-" + key, conversationId);
  }
  fetch(api + "/widget-config/" + encodeURIComponent(key))
    .then(function (response) { return response.ok ? response.json() : null; })
    .then(function (config) {
      aiEnabled = Boolean(config && config.aiEnabled);
      if (aiEnabled) panel.querySelector("[data-intro]").textContent = "I’m Opendesk’s AI support agent. I can help with common questions or bring in a person when needed.";
    })
    .catch(function () {
      panel.querySelector('[role="status"]').textContent = "Could not connect to support. Please refresh and try again.";
      panel.querySelector('button[type="submit"]').disabled = true;
    });
  panel.querySelector("form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var form = event.currentTarget;
    var submit = form.querySelector('button[type="submit"]');
    var status = form.querySelector('[role="status"]');
    submit.disabled = true;
    status.textContent = "Sending…";
    var values = new FormData(form);
    var message = values.get("text");
    try {
      var response = await fetch(api + (aiEnabled ? "/copilot/customer" : "/widget-message"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(aiEnabled
          ? { publicKey: key, conversationId: conversationId, name: values.get("name"), email: values.get("email"), subject: values.get("subject"), message: message }
          : { publicKey: key, name: values.get("name"), email: values.get("email"), subject: values.get("subject"), text: message })
      });
      var result = await response.json();
      if (!response.ok && !(aiEnabled && result.ticketId && result.escalated)) throw new Error(result.error || "Could not send message");
      if (aiEnabled) {
        var thread = panel.querySelector("[data-thread]");
        [[ "You", message ], [ "Support", result.reply || result.error ]].forEach(function (item) {
          var bubble = document.createElement("p");
          bubble.style.cssText = "white-space:pre-wrap;background:" + (item[0] === "You" ? "#f0fdfa" : "#f1f5f9") + ";padding:10px;border-radius:8px;margin:8px 0";
          bubble.textContent = item[0] + ": " + item[1];
          thread.appendChild(bubble);
        });
        form.querySelector("[data-identity]").style.display = "none";
        form.querySelector('[name="name"]').required = false;
        form.querySelector('[name="email"]').required = false;
        form.querySelector('[name="subject"]').required = false;
        form.querySelector('[name="text"]').value = "";
        status.textContent = result.escalated ? "A human support agent will follow up on request #" + result.ticketId + "." : "Request #" + result.ticketId + (result.followUpScheduled ? " — I’ll check in if we need more details." : "");
        thread.scrollTop = thread.scrollHeight;
        if (result.appointmentSlots && result.appointmentSlots.length) {
          var slots = document.createElement("div");
          slots.style.cssText = "display:grid;gap:6px;margin:8px 0";
          result.appointmentSlots.forEach(function (slot) {
            var choice = document.createElement("button");
            choice.type = "button";
            choice.textContent = new Date(slot).toLocaleString();
            choice.style.cssText = "border:1px solid #c1c7d0;border-radius:6px;background:#fff;padding:8px;cursor:pointer;text-align:left";
            choice.addEventListener("click", async function () {
              choice.disabled = true;
              status.textContent = "Booking your appointment…";
              try {
                var booking = await fetch(api + "/copilot/customer", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    publicKey: key,
                    conversationId: conversationId,
                    name: values.get("name"),
                    email: values.get("email"),
                    subject: values.get("subject"),
                    message: "I selected this appointment time.",
                    bookAppointmentStartAt: slot
                  })
                });
                var booked = await booking.json();
                if (!booking.ok) throw new Error(booked.error || "Could not book this time");
                var confirmation = document.createElement("p");
                confirmation.style.cssText = "white-space:pre-wrap;background:#f1f5f9;padding:10px;border-radius:8px;margin:8px 0";
                confirmation.textContent = "Support: " + booked.reply;
                thread.appendChild(confirmation);
                slots.remove();
                status.textContent = "Appointment booked for request #" + booked.ticketId + ".";
                thread.scrollTop = thread.scrollHeight;
              } catch (error) {
                status.textContent = error instanceof Error ? error.message : "Could not book this time. Please choose another slot.";
                choice.disabled = false;
              }
            });
            slots.appendChild(choice);
          });
          thread.appendChild(slots);
          thread.scrollTop = thread.scrollHeight;
        }
      } else {
        form.reset();
        status.textContent = "Thanks — your request #" + result.ticketId + " has been sent.";
      }
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "Could not send message. Please try again.";
    } finally {
      submit.disabled = false;
    }
  });
  document.body.appendChild(button);
  document.body.appendChild(panel);
})();
`);
  },
);

router.get(
  "/widget-config/:publicKey",
  asyncHandler(async (req, res) => {
    const connection = await findEmbeddableConnection(req.params.publicKey ?? "", req.header("origin"));
    const settings = await getSettings();
    res.json({ name: connection.name, aiEnabled: settings.aiAgentEnabled === "true" && connection.type === "WEBSITE" });
  }),
);

router.post(
  "/widget-message",
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        publicKey: z.string().min(20).max(100),
        name: z.string().min(1).max(100),
        email: z.string().email(),
        subject: z.string().min(1).max(250),
        text: z.string().min(1).max(20_000),
      }),
      req.body,
    );
    const connection = await findEmbeddableConnection(body.publicKey, req.header("origin"));
    const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";
    const now = Date.now();
    const recent = (widgetAttempts.get(ip) ?? []).filter((timestamp) => now - timestamp < 15 * 60_000);
    if (recent.length >= 10) throw new HttpError(429, "Too many messages. Please try again later.");
    recent.push(now);
    widgetAttempts.set(ip, recent);

    const result = await ingestChannelMessage({
      type: connection.type as "WEBSITE" | "APPLICATION",
      externalId: body.email,
      email: body.email,
      name: body.name,
      subject: body.subject,
      text: body.text,
      conversationId: `widget-${connection.id}-${body.email.toLowerCase()}`,
    });
    res.status(result.threaded ? 200 : 201).json(result);
  }),
);

router.post(
  "/mobile/message",
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        publicKey: z.string().min(20).max(100),
        conversationToken: z.string().min(32).max(200).optional(),
        externalId: z.string().min(1).max(200).optional(),
        name: z.string().min(1).max(100).optional(),
        email: z.string().email().optional(),
        phone: z.string().max(50).optional(),
        subject: z.string().min(1).max(250).optional(),
        text: z.string().min(1).max(20_000),
      }),
      req.body,
    );
    const connection = await prisma.channelConnection.findFirst({
      where: { publicKey: body.publicKey, type: "APPLICATION", enabled: true },
    });
    if (!connection) throw new HttpError(404, "Application connection not found");

    const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";
    const rateLimitKey = `${connection.id}:${ip}`;
    const now = Date.now();
    const recent = (widgetAttempts.get(rateLimitKey) ?? []).filter((timestamp) => now - timestamp < 15 * 60_000);
    if (recent.length >= 30) throw new HttpError(429, "Too many messages. Please try again later.");
    recent.push(now);
    widgetAttempts.set(rateLimitKey, recent);

    if (body.conversationToken) {
      const tokenHash = createHash("sha256").update(body.conversationToken).digest("hex");
      const conversation = await prisma.mobileConversation.findUnique({
        where: { tokenHash },
        include: { ticket: { include: { requester: true } } },
      });
      if (!conversation || conversation.channelConnectionId !== connection.id) throw new HttpError(404, "Conversation not found");
      if (conversation.ticket.status === "CLOSED") throw new HttpError(400, "This conversation is closed");
      const comment = await addComment({
        ticketId: conversation.ticketId,
        author: publicUser(conversation.ticket.requester),
        body: body.text,
        public: true,
        via: "APPLICATION",
      });
      return res.status(200).json({ ticketId: conversation.ticketId, threaded: true, conversationToken: body.conversationToken, commentId: comment.id });
    }

    if (!body.externalId || !body.name || !body.email || !body.subject) {
      throw new HttpError(400, "externalId, name, email and subject are required to start a conversation");
    }
    const email = body.email.toLowerCase();
    const organization = await prisma.organization.findFirst({ where: { domain: email.split("@")[1] } });
    const requester = await prisma.user.upsert({
      where: { email },
      update: { name: body.name, ...(body.phone ? { phone: body.phone } : {}) },
      create: {
        email,
        name: body.name,
        phone: body.phone,
        role: "CUSTOMER",
        organizationId: organization?.id,
      },
    });
    if (requester.role !== "CUSTOMER") throw new HttpError(403, "An agent account cannot start a customer chat");

    const ticket = await createTicket({
      subject: body.subject,
      body: body.text,
      requesterId: requester.id,
      channel: "APPLICATION",
      actor: publicUser(requester),
    });
    const conversationToken = randomBytes(32).toString("base64url");
    await prisma.mobileConversation.create({
      data: {
        ticketId: ticket.id,
        channelConnectionId: connection.id,
        externalId: body.externalId,
        tokenHash: createHash("sha256").update(conversationToken).digest("hex"),
      },
    });
    res.status(201).json({ ticketId: ticket.id, threaded: false, conversationToken });
  }),
);

router.post(
  "/mobile/conversation",
  asyncHandler(async (req, res) => {
    const query = parse(z.object({ publicKey: z.string().min(20).max(100), conversationToken: z.string().min(32).max(200) }), req.body);
    const connection = await prisma.channelConnection.findFirst({
      where: { publicKey: query.publicKey, type: "APPLICATION", enabled: true },
    });
    if (!connection) throw new HttpError(404, "Application connection not found");
    const tokenHash = createHash("sha256").update(query.conversationToken).digest("hex");
    const conversation = await prisma.mobileConversation.findUnique({
      where: { tokenHash },
      include: {
        ticket: {
          include: {
            requester: { select: { id: true } },
            comments: {
              where: { public: true },
              orderBy: { createdAt: "asc" },
              include: { author: { select: { id: true, name: true } } },
            },
          },
        },
      },
    });
    if (!conversation || conversation.channelConnectionId !== connection.id) throw new HttpError(404, "Conversation not found");
    res.json({
      ticketId: conversation.ticketId,
      subject: conversation.ticket.subject,
      status: conversation.ticket.status,
      messages: conversation.ticket.comments.map((comment) => ({
        id: comment.id,
        body: comment.body,
        createdAt: comment.createdAt,
        authorName: comment.author?.name ?? "Support",
        fromCustomer: comment.author?.id === conversation.ticket.requester.id,
      })),
    });
  }),
);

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

router.post(
  "/whatsapp",
  asyncHandler(async (req, res) => {
    if (!channelHeaders(req)) throw new HttpError(401, "Invalid inbound token");
    const body = parse(
      z.object({
        externalId: z.string().min(1).max(200),
        name: z.string().max(100).optional(),
        phone: z.string().max(50).optional(),
        email: z.string().email().optional(),
        text: z.string().min(1).max(100_000),
        subject: z.string().max(250).optional(),
        conversationId: z.string().max(200).optional(),
      }),
      req.body,
    );
    const result = await ingestChannelMessage({
      type: "WHATSAPP",
      externalId: body.externalId,
      name: body.name,
      phone: body.phone,
      email: body.email,
      subject: body.subject || "WhatsApp message",
      text: body.text,
      conversationId: body.conversationId,
    });
    res.status(result.threaded ? 200 : 201).json(result);
  }),
);

router.post(
  "/sms",
  asyncHandler(async (req, res) => {
    if (!channelHeaders(req)) throw new HttpError(401, "Invalid inbound token");
    const body = parse(
      z.object({
        externalId: z.string().min(1).max(200),
        name: z.string().max(100).optional(),
        phone: z.string().max(50).optional(),
        email: z.string().email().optional(),
        text: z.string().min(1).max(100_000),
        subject: z.string().max(250).optional(),
        conversationId: z.string().max(200).optional(),
      }),
      req.body,
    );
    const result = await ingestChannelMessage({
      type: "SMS",
      externalId: body.externalId,
      name: body.name,
      phone: body.phone,
      email: body.email,
      subject: body.subject || "SMS message",
      text: body.text,
      conversationId: body.conversationId,
    });
    res.status(result.threaded ? 200 : 201).json(result);
  }),
);

router.post(
  "/application",
  asyncHandler(async (req, res) => {
    if (!channelHeaders(req)) throw new HttpError(401, "Invalid inbound token");
    const body = parse(
      z.object({
        externalId: z.string().min(1).max(200),
        name: z.string().max(100).optional(),
        phone: z.string().max(50).optional(),
        email: z.string().email().optional(),
        subject: z.string().min(1).max(250),
        text: z.string().min(1).max(100_000),
        conversationId: z.string().max(200).optional(),
      }),
      req.body,
    );
    const result = await ingestChannelMessage({ type: "APPLICATION", ...body });
    res.status(result.threaded ? 200 : 201).json(result);
  }),
);

router.post(
  "/website",
  asyncHandler(async (req, res) => {
    if (!channelHeaders(req)) throw new HttpError(401, "Invalid inbound token");
    const body = parse(
      z.object({
        externalId: z.string().min(1).max(200),
        name: z.string().max(100).optional(),
        phone: z.string().max(50).optional(),
        email: z.string().email().optional(),
        subject: z.string().min(1).max(250),
        text: z.string().min(1).max(100_000),
        conversationId: z.string().max(200).optional(),
      }),
      req.body,
    );
    const result = await ingestChannelMessage({ type: "WEBSITE", ...body });
    res.status(result.threaded ? 200 : 201).json(result);
  }),
);

export default router;
