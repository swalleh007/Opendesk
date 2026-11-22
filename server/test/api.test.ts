import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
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
