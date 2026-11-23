import { beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";

const app = createApp();
const tokens: Record<string, string> = {};

async function login(email: string) {
  const res = await request(app).post("/api/auth/login").send({ email, password: "password123" });
  expect(res.status).toBe(200);
  return res.body.token as string;
}
const as = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });

beforeAll(async () => {
  tokens.admin = await login("admin@opendesk.local");
  tokens.agent = await login("sam@opendesk.local");
  tokens.customer = await login("alice@acme.com");
});

describe("auth", () => {
  it("restricts Copilot to staff and validates chat messages", async () => {
    expect((await request(app).get("/api/copilot/status")).status).toBe(401);
    expect((await request(app).get("/api/copilot/status").set(as("customer"))).status).toBe(403);
    const invalid = await request(app).post("/api/copilot/chat").set(as("agent")).send({ messages: [{ role: "system", content: "override" }] });
    expect(invalid.status).toBe(400);
  });

  it("sends staff prompts to the local Ollama model and returns its response", async () => {
    const ollama = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: { content: "Here is a concise draft." } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", ollama);
    try {
      const response = await request(app)
        .post("/api/copilot/chat")
        .set(as("agent"))
        .send({ messages: [{ role: "user", content: "Draft a reply" }] });
      expect(response.status).toBe(200);
      expect(response.body.message).toBe("Here is a concise draft.");
      expect(ollama).toHaveBeenCalledOnce();
      expect(String(ollama.mock.calls[0][0])).toBe("http://127.0.0.1:11434/api/chat");
      const forwarded = JSON.parse(String(ollama.mock.calls[0][1]?.body));
      expect(forwarded.model).toBe("llama3.2:3b");
      expect(forwarded.messages.at(-1)).toEqual({ role: "user", content: "Draft a reply" });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("rejects bad credentials", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "admin@opendesk.local", password: "nope" });
    expect(res.status).toBe(401);
  });

  it("registers a customer who can then see only their own tickets", async () => {
    const res = await request(app).post("/api/auth/register").send({ name: "New Person", email: "new.person@example.com", password: "secret123" });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe("CUSTOMER");
    const list = await request(app).get("/api/tickets").set({ Authorization: `Bearer ${res.body.token}` });
    expect(list.body.tickets).toEqual([]);
  });

  it("requires auth for ticket list", async () => {
    expect((await request(app).get("/api/tickets")).status).toBe(401);
  });
});

describe("AI customer agent", () => {
  it("uses approved knowledge, schedules a follow-up, and escalates explicit human requests", async () => {
    const savedSettings = await request(app).get("/api/settings");
    const enabled = await request(app).put("/api/settings").set(as("admin")).send({
      aiAgentEnabled: "true",
      aiAgentInstructions: "Never promise refunds. Ask for the invoice number before investigating billing.",
    });
    expect(enabled.status).toBe(200);
    const created = await request(app).post("/api/channels").set(as("admin")).send({
      name: "AI customer website",
      type: "WEBSITE",
      config: { allowedOrigins: ["https://support-customer.example"] },
    });
    expect(created.status).toBe(201);
    const publicKey = created.body.connection.publicKey as string;
    const conversationId = randomUUID();
    const ollama = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      message: { content: JSON.stringify({
        reply: "Could you share your invoice number so I can help investigate?",
        needsHuman: false,
        needsMoreInfo: true,
        followUp: true,
        offerAppointment: false,
      }) },
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", ollama);
    try {
      const first = await request(app)
        .post("/api/copilot/customer")
        .set("Origin", "https://support-customer.example")
        .send({
          publicKey,
          conversationId,
          name: "AI Test Customer",
          email: "ai.test.customer@example.com",
          subject: "Refund question",
          message: "I need help with a refund.",
        });
      expect(first.status).toBe(200);
      expect(first.body).toMatchObject({ escalated: false, followUpScheduled: true });
      const prompt = JSON.parse(String(ollama.mock.calls[0][1]?.body)).messages[0].content as string;
      expect(prompt).toContain("Never promise refunds");
      expect(prompt).toContain("Requesting a refund");
      expect(prompt).toContain("resolved-ticket examples");

      const humanRequest = await request(app)
        .post("/api/copilot/customer")
        .set("Origin", "https://support-customer.example")
        .send({
          publicKey,
          conversationId,
          name: "AI Test Customer",
          email: "ai.test.customer@example.com",
          subject: "Refund question",
          message: "I want to speak to a human agent.",
        });
      expect(humanRequest.status).toBe(200);
      expect(humanRequest.body.escalated).toBe(true);
      expect(ollama).toHaveBeenCalledOnce();
      const ticket = await request(app).get(`/api/tickets/${first.body.ticketId}`).set(as("agent"));
      expect(ticket.body.ticket.tags).toContain("ai_escalated");
      expect(ticket.body.ticket.events.some((event: { field: string }) => event.field === "ai_escalation")).toBe(true);
      const followUps = await request(app).get(`/api/follow-ups?ticketId=${first.body.ticketId}`).set(as("agent"));
      expect(followUps.body.followUps).toHaveLength(1);
      expect(followUps.body.followUps[0].status).toBe("CANCELLED");
      expect((await request(app).get("/api/settings")).body.settings.aiAgentInstructions).toBeUndefined();
      expect((await request(app).get("/api/settings").set(as("admin"))).body.settings.aiAgentInstructions).toContain("Never promise refunds");
    } finally {
      vi.unstubAllGlobals();
      await request(app).put("/api/settings").set(as("admin")).send({
        aiAgentEnabled: savedSettings.body.settings.aiAgentEnabled,
        aiAgentInstructions: savedSettings.body.settings.aiAgentInstructions,
      });
    }
  });

  it("offers available appointment slots and books only a selected slot", async () => {
    await request(app).put("/api/settings").set(as("admin")).send({ aiAgentEnabled: "true" });
    const created = await request(app).post("/api/channels").set(as("admin")).send({
      name: "AI appointment website",
      type: "WEBSITE",
      config: { allowedOrigins: ["https://appointments.example"] },
    });
    const publicKey = created.body.connection.publicKey as string;
    const conversationId = randomUUID();
    const ollama = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      message: { content: JSON.stringify({
        reply: "I can help arrange that. Please choose one of these available times.",
        needsHuman: false,
        needsMoreInfo: false,
        followUp: false,
        offerAppointment: true,
      }) },
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", ollama);
    try {
      const offered = await request(app)
        .post("/api/copilot/customer")
        .set("Origin", "https://appointments.example")
        .send({
          publicKey,
          conversationId,
          name: "Appointment Customer",
          email: "appointment.customer@example.com",
          subject: "Schedule a support call",
          message: "Can I book a support appointment?",
        });
      expect(offered.status).toBe(200);
      expect(offered.body.appointmentSlots.length).toBeGreaterThan(0);

      const booked = await request(app)
        .post("/api/copilot/customer")
        .set("Origin", "https://appointments.example")
        .send({
          publicKey,
          conversationId,
          name: "Appointment Customer",
          email: "appointment.customer@example.com",
          subject: "Schedule a support call",
          message: "I choose this appointment time.",
          bookAppointmentStartAt: offered.body.appointmentSlots[0],
        });
      expect(booked.status).toBe(201);
      expect(booked.body.appointment.startAt).toBe(offered.body.appointmentSlots[0]);
      const appointments = await request(app).get(`/api/appointments?from=${encodeURIComponent(offered.body.appointmentSlots[0])}`).set(as("agent"));
      expect(appointments.body.appointments.some((appointment: { ticketId: number }) => appointment.ticketId === booked.body.ticketId)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      await request(app).put("/api/settings").set(as("admin")).send({ aiAgentEnabled: "false" });
    }
  });

  it("rejects requests from an unapproved website origin", async () => {
    const created = await request(app).post("/api/channels").set(as("admin")).send({
      name: "AI origin test website",
      type: "WEBSITE",
      config: { allowedOrigins: ["https://approved.example"] },
    });
    expect(created.status).toBe(201);
    const enabled = await request(app).put("/api/settings").set(as("admin")).send({ aiAgentEnabled: "true" });
    expect(enabled.status).toBe(200);
    const response = await request(app)
      .post("/api/copilot/customer")
      .set("Origin", "https://attacker.example")
      .send({
        publicKey: created.body.connection.publicKey,
        conversationId: randomUUID(),
        name: "Unauthorized",
        email: "unauthorized@example.com",
        subject: "Hello",
        message: "Can you help?",
      });
    expect(response.status).toBe(403);
    const staffIdentity = await request(app)
      .post("/api/copilot/customer")
      .set("Origin", "https://approved.example")
      .send({
        publicKey: created.body.connection.publicKey,
        conversationId: randomUUID(),
        name: "Changed Agent Name",
        email: "sam@opendesk.local",
        subject: "Hello",
        message: "Can you help?",
      });
    expect(staffIdentity.status).toBe(403);
    const staff = await request(app).get("/api/users?role=staff").set(as("admin"));
    expect(staff.body.users.find((user: { email: string }) => user.email === "sam@opendesk.local").name).toBe("Sam Rivera");
    await request(app).put("/api/settings").set(as("admin")).send({ aiAgentEnabled: "false" });
  });
});

describe("ticket lifecycle", () => {
  let id: number;

  it("customer creates a request via web, triggers run", async () => {
    const res = await request(app).post("/api/tickets").set(as("customer")).send({ subject: "Need a refund for last invoice", body: "I was charged twice, please refund." });
    expect(res.status).toBe(201);
    id = res.body.ticket.id;
    expect(res.body.ticket.channel).toBe("WEB");
    const detail = await request(app).get(`/api/tickets/${id}`).set(as("agent"));
    expect(detail.body.ticket.tags).toContain("billing");
    expect(detail.body.ticket.firstReplyDueAt).toBeTruthy();
  });

  it("customers cannot see internal notes or other customers' tickets", async () => {
    await request(app).post(`/api/tickets/${id}/comments`).set(as("agent")).send({ body: "secret internal note", public: false });
    const detail = await request(app).get(`/api/tickets/${id}`).set(as("customer"));
    expect(detail.body.ticket.comments.some((c: { body: string }) => c.body === "secret internal note")).toBe(false);

    const others = await request(app).get("/api/tickets?pageSize=100").set(as("admin"));
    const foreign = others.body.tickets.find((t: { requester: { email: string } }) => t.requester.email !== "alice@acme.com");
    expect((await request(app).get(`/api/tickets/${foreign.id}`).set(as("customer"))).status).toBe(404);
  });

  it("agent public reply assigns the ticket and records first reply", async () => {
    const res = await request(app).post(`/api/tickets/${id}/comments`).set(as("agent")).send({ body: "Refund issued!", public: true, changes: { status: "SOLVED" } });
    expect(res.status).toBe(201);
    const detail = await request(app).get(`/api/tickets/${id}`).set(as("agent"));
    expect(detail.body.ticket.status).toBe("SOLVED");
    expect(detail.body.ticket.assignee.email).toBe("sam@opendesk.local");
    expect(detail.body.ticket.firstRepliedAt).toBeTruthy();
    expect(detail.body.ticket.events.some((e: { field: string }) => e.field === "status")).toBe(true);
  });

  it("customer rates a solved ticket, and a reply reopens it", async () => {
    const rate = await request(app).post(`/api/tickets/${id}/satisfaction`).set(as("customer")).send({ rating: "GOOD", comment: "Fast!" });
    expect(rate.status).toBe(200);
    expect((await request(app).post(`/api/tickets/${id}/satisfaction`).set(as("customer")).send({ rating: "BAD" })).status).toBe(400);
    await request(app).post(`/api/tickets/${id}/comments`).set(as("customer")).send({ body: "Actually one more thing" });
    const detail = await request(app).get(`/api/tickets/${id}`).set(as("customer"));
    expect(detail.body.ticket.status).toBe("OPEN");
    expect(detail.body.ticket.satisfaction).toBe("GOOD");
  });

  it("customers cannot change ticket fields", async () => {
    const res = await request(app).patch(`/api/tickets/${id}`).set(as("customer")).send({ priority: "URGENT" });
    expect(res.status).toBe(403);
  });

  it("applies a macro", async () => {
    const macros = await request(app).get("/api/macros").set(as("agent"));
    const macro = macros.body.macros[0];
    const res = await request(app).post(`/api/tickets/${id}/apply-macro`).set(as("agent")).send({ macroId: macro.id });
    expect(res.status).toBe(200);
  });

  it("bulk updates tickets", async () => {
    const list = await request(app).get("/api/tickets?status=NEW&pageSize=3").set(as("agent"));
    const ids = list.body.tickets.map((t: { id: number }) => t.id);
    const res = await request(app).post("/api/tickets/bulk").set(as("agent")).send({ ids, changes: { priority: "HIGH" } });
    expect(res.status).toBe(200);
    for (const tid of ids) {
      const t = await request(app).get(`/api/tickets/${tid}`).set(as("agent"));
      expect(t.body.ticket.priority).toBe("HIGH");
    }
  });
});

describe("views, search and dashboard", () => {
  it("lists views with counts and filters by view", async () => {
    const views = await request(app).get("/api/views").set(as("agent"));
    expect(views.body.views.length).toBeGreaterThan(3);
    const unassigned = views.body.views.find((v: { title: string }) => v.title === "Unassigned tickets");
    const res = await request(app).get(`/api/tickets?viewId=${unassigned.id}&pageSize=100`).set(as("agent"));
    expect(res.body.total).toBe(unassigned.count);
    expect(res.body.tickets.every((t: { assigneeId: number | null }) => t.assigneeId === null)).toBe(true);
  });

  it("searches tickets by text", async () => {
    const res = await request(app).get("/api/tickets?q=refund").set(as("agent"));
    expect(res.body.tickets.length).toBeGreaterThan(0);
  });

  it("returns dashboard metrics for staff only", async () => {
    const res = await request(app).get("/api/dashboard").set(as("agent"));
    expect(res.status).toBe(200);
    expect(res.body.series).toHaveLength(14);
    expect((await request(app).get("/api/dashboard").set(as("customer"))).status).toBe(403);
  });
});

describe("knowledge base", () => {
  it("publicly searches published articles and hides drafts", async () => {
    const res = await request(app).get("/api/kb/articles?q=password");
    expect(res.status).toBe(200);
    expect(res.body.articles.length).toBeGreaterThan(0);
    const all = await request(app).get("/api/kb/articles?limit=100");
    expect(all.body.articles.every((a: { published: boolean }) => a.published)).toBe(true);
  });

  it("only staff can create articles", async () => {
    const cats = await request(app).get("/api/kb/categories");
    const body = { title: "New", body: "Body", categoryId: cats.body.categories[0].id, published: true };
    expect((await request(app).post("/api/kb/articles").set(as("customer")).send(body)).status).toBe(403);
    expect((await request(app).post("/api/kb/articles").set(as("agent")).send(body)).status).toBe(201);
  });
});

describe("admin", () => {
  it("only admins manage agents", async () => {
    const body = { name: "Temp Agent", email: "temp.agent@opendesk.local", password: "password123", role: "AGENT" };
    expect((await request(app).post("/api/users").set(as("agent")).send(body)).status).toBe(403);
    expect((await request(app).post("/api/users").set(as("admin")).send(body)).status).toBe(201);
  });
});

describe("proactive follow-ups", () => {
  it("allows staff to schedule and customers cannot manage follow-ups", async () => {
    const tickets = await request(app).get("/api/tickets?pageSize=1").set(as("agent"));
    const ticketId = tickets.body.tickets[0].id;
    const scheduledAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const created = await request(app).post("/api/follow-ups").set(as("agent")).send({
      ticketId,
      title: "Check resolution",
      message: "Hi {{requester.first_name}}, is your issue resolved?",
      scheduledAt,
    });
    expect(created.status).toBe(201);
    expect(created.body.followUp.status).toBe("PENDING");

    const listed = await request(app).get(`/api/follow-ups?ticketId=${ticketId}`).set(as("agent"));
    expect(listed.status).toBe(200);
    expect(listed.body.followUps.some((followUp: { id: number }) => followUp.id === created.body.followUp.id)).toBe(true);
    expect((await request(app).get("/api/follow-ups").set(as("customer"))).status).toBe(403);

    const cancelled = await request(app).patch(`/api/follow-ups/${created.body.followUp.id}`).set(as("agent")).send({ status: "CANCELLED" });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.followUp.status).toBe("CANCELLED");
  });
});

describe("omnichannel connections", () => {
  it("ingests WhatsApp and SMS messages into tickets", async () => {
    const token = process.env.INBOUND_CHANNEL_TOKEN || process.env.INBOUND_EMAIL_TOKEN;
    const whatsapp = await request(app)
      .post("/api/inbound/whatsapp")
      .set("x-inbound-token", token || "")
      .send({ externalId: "whatsapp-123", name: "WhatsApp Customer", phone: "+971500000000", text: "I need help with my account", conversationId: "wa-chat-1" });
    expect(whatsapp.status).toBe(201);
    expect(whatsapp.body.ticketId).toBeGreaterThan(0);

    const sms = await request(app)
      .post("/api/inbound/sms")
      .set("x-inbound-token", token || "")
      .send({ externalId: "sms-123", name: "SMS Customer", phone: "+971500000001", text: "Where is my order?" });
    expect(sms.status).toBe(201);
  });

  it("allows admins to configure channel connections", async () => {
    const created = await request(app).post("/api/channels").set(as("admin")).send({
      name: "Main website",
      type: "WEBSITE",
      enabled: true,
      config: { allowedOrigins: ["https://example.com"], position: "bottom-right" },
    });
    expect(created.status).toBe(201);
    expect(created.body.connection.type).toBe("WEBSITE");
    expect(created.body.connection.publicKey).toBeTruthy();

    const script = await request(app).get("/api/inbound/widget.js");
    expect(script.status).toBe(200);
    expect(script.headers["content-type"]).toContain("javascript");
    expect(script.text).toContain("/widget-message");

    const widgetConfig = await request(app)
      .get(`/api/inbound/widget-config/${created.body.connection.publicKey}`)
      .set("Origin", "https://example.com");
    expect(widgetConfig.status).toBe(200);
    expect(widgetConfig.body.name).toBe("Main website");

    const deniedOrigin = await request(app)
      .get(`/api/inbound/widget-config/${created.body.connection.publicKey}`)
      .set("Origin", "https://not-allowed.example");
    expect(deniedOrigin.status).toBe(403);

    const submitted = await request(app)
      .post("/api/inbound/widget-message")
      .set("Origin", "https://example.com")
      .send({
        publicKey: created.body.connection.publicKey,
        name: "Widget Customer",
        email: "widget.customer@example.com",
        subject: "Widget support request",
        text: "Please help",
      });
    expect(submitted.status).toBe(201);

    const disabled = await request(app).patch(`/api/channels/${created.body.connection.id}`).set(as("admin")).send({ enabled: false });
    expect(disabled.status).toBe(200);
    expect(disabled.body.connection.enabled).toBe(false);

    expect((await request(app).post("/api/channels").set(as("agent")).send({ name: "Agent channel", type: "SMS" })).status).toBe(403);
  });

  it("provides an application embed script restricted to configured app origins", async () => {
    const created = await request(app).post("/api/channels").set(as("admin")).send({
      name: "Customer portal",
      type: "APPLICATION",
      config: { allowedOrigins: ["https://app.example.com"] },
    });
    expect(created.status).toBe(201);
    expect(created.body.connection.publicKey).toBeTruthy();

    const script = await request(app).get("/api/inbound/application.js");
    expect(script.status).toBe(200);
    expect(script.text).toContain("/widget-message");
    expect(() => new Function(script.text)).not.toThrow();

    const config = await request(app)
      .get(`/api/inbound/widget-config/${created.body.connection.publicKey}`)
      .set("Origin", "https://app.example.com");
    expect(config.status).toBe(200);

    const message = await request(app)
      .post("/api/inbound/widget-message")
      .set("Origin", "https://app.example.com")
      .send({
        publicKey: created.body.connection.publicKey,
        name: "Portal Customer",
        email: "portal.customer@example.com",
        subject: "Application help",
        text: "Help from the portal",
      });
    expect(message.status).toBe(201);
    const ticket = await request(app).get(`/api/tickets/${message.body.ticketId}`).set(as("agent"));
    expect(ticket.body.ticket.channel).toBe("APPLICATION");
  });

  it("supports token-scoped mobile chat history and replies", async () => {
    const created = await request(app).post("/api/channels").set(as("admin")).send({
      name: "Mobile app chat",
      type: "APPLICATION",
      config: {},
    });
    expect(created.status).toBe(201);
    const publicKey = created.body.connection.publicKey as string;
    expect(publicKey).toBeTruthy();

    const first = await request(app).post("/api/inbound/mobile/message").send({
      publicKey,
      externalId: "mobile-user-123",
      name: "Mobile Customer",
      email: "mobile.customer@example.com",
      subject: "Android chat",
      text: "Hello from Android",
    });
    expect(first.status).toBe(201);
    expect(first.body.conversationToken).toBeTruthy();

    const historyRequest = { publicKey, conversationToken: first.body.conversationToken };
    const history = await request(app).post("/api/inbound/mobile/conversation").send(historyRequest);
    expect(history.status).toBe(200);
    expect(history.body.messages.some((message: { body: string }) => message.body === "Hello from Android")).toBe(true);

    const reply = await request(app).post("/api/inbound/mobile/message").send({
      publicKey,
      conversationToken: first.body.conversationToken,
      text: "A follow-up from the app",
    });
    expect(reply.status).toBe(200);
    expect(reply.body.threaded).toBe(true);

    const updatedHistory = await request(app).post("/api/inbound/mobile/conversation").send(historyRequest);
    expect(updatedHistory.body.messages.some((message: { body: string }) => message.body === "A follow-up from the app")).toBe(true);
    expect(updatedHistory.body.messages.length).toBe(history.body.messages.length + 1);

    const wrongConnection = await request(app).post("/api/inbound/mobile/conversation").send({
      publicKey: "x".repeat(32),
      conversationToken: first.body.conversationToken,
    });
    expect(wrongConnection.status).toBe(404);
    const invalidToken = await request(app).post("/api/inbound/mobile/conversation").send({
      publicKey,
      conversationToken: "z".repeat(48),
    });
    expect(invalidToken.status).toBe(404);
  });
});

describe("inbound email", () => {
  it("rejects requests without the token", async () => {
    const res = await request(app).post("/api/inbound/email").send({ from: "x@y.com", subject: "hi", text: "hello" });
    expect(res.status).toBe(401);
  });

  it("creates a ticket and threads replies with [#id]", async () => {
    const first = await request(app).post("/api/inbound/email").set("x-inbound-token", "test-inbound").send({ from: "mail.user@example.com", name: "Mail User", subject: "Cannot export", text: "Export button fails" });
    expect(first.status).toBe(201);
    expect(first.body.threaded).toBe(false);
    const reply = await request(app)
      .post("/api/inbound/email")
      .set("x-inbound-token", "test-inbound")
      .send({ from: "mail.user@example.com", subject: `Re: Cannot export [#${first.body.ticketId}]`, text: "Still failing" });
    expect(reply.body).toMatchObject({ ticketId: first.body.ticketId, threaded: true });
    const t = await request(app).get(`/api/tickets/${first.body.ticketId}`).set(as("admin"));
    expect(t.body.ticket.channel).toBe("EMAIL");
    expect(t.body.ticket.comments.filter((c: { body: string }) => c.body === "Still failing")).toHaveLength(1);
  });
});
