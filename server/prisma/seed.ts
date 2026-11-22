import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// Deterministic pseudo-random so seeds are reproducible.
let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T>(arr: T[]) => arr[Math.floor(rand() * arr.length)];

async function main() {
  const passwordHash = await bcrypt.hash("password123", 10);

  await prisma.setting.createMany({
    data: [
      { key: "helpdeskName", value: "Opendesk" },
      { key: "brandColor", value: "#0f766e" },
      { key: "supportEmail", value: "support@opendesk.local" },
      { key: "helpCenterTitle", value: "How can we help?" },
    ],
  });

  await prisma.slaPolicy.createMany({
    data: [
      { priority: "URGENT", firstReplyMinutes: 60, resolutionMinutes: 8 * 60 },
      { priority: "HIGH", firstReplyMinutes: 4 * 60, resolutionMinutes: 24 * 60 },
      { priority: "NORMAL", firstReplyMinutes: 8 * 60, resolutionMinutes: 3 * 24 * 60 },
      { priority: "LOW", firstReplyMinutes: 24 * 60, resolutionMinutes: 7 * 24 * 60 },
    ],
  });

  const admin = await prisma.user.create({ data: { name: "Ada Admin", email: "admin@opendesk.local", role: "ADMIN", passwordHash } });
  const agents = await Promise.all(
    [
      ["Sam Rivera", "sam@opendesk.local"],
      ["Priya Patel", "priya@opendesk.local"],
      ["Jonas Berg", "jonas@opendesk.local"],
    ].map(([name, email]) => prisma.user.create({ data: { name, email, role: "AGENT", passwordHash } })),
  );
  const staff = [admin, ...agents];

  const support = await prisma.group.create({
    data: { name: "Support", description: "Tier 1 — general questions", members: { create: staff.map((u) => ({ userId: u.id })) } },
  });
  const billing = await prisma.group.create({
    data: { name: "Billing", description: "Invoices, refunds and plans", members: { create: [{ userId: agents[1].id }, { userId: admin.id }] } },
  });
  const technical = await prisma.group.create({
    data: { name: "Technical", description: "Tier 2 — bugs and integrations", members: { create: [{ userId: agents[0].id }, { userId: agents[2].id }] } },
  });
  const groups = [support, billing, technical];

  const orgs = await Promise.all(
    [
      ["Acme Corp", "acme.com", "Enterprise plan. Renewal in March."],
      ["Globex", "globex.com", "Prefers phone follow-ups."],
      ["Initech", "initech.com", null],
    ].map(([name, domain, notes]) => prisma.organization.create({ data: { name: name!, domain, notes } })),
  );

  const customerSeed: [string, string, number | null][] = [
    ["Alice Johnson", "alice@acme.com", 0],
    ["Bob Smith", "bob@acme.com", 0],
    ["Carol White", "carol@globex.com", 1],
    ["Dan Brown", "dan@globex.com", 1],
    ["Eve Davis", "eve@initech.com", 2],
    ["Frank Miller", "frank@initech.com", 2],
    ["Grace Lee", "grace@gmail.com", null],
    ["Henry Wilson", "henry@outlook.com", null],
    ["Isla Moore", "isla@yahoo.com", null],
    ["Jack Taylor", "jack@proton.me", null],
  ];
  const customers = await Promise.all(
    customerSeed.map(([name, email, org]) =>
      prisma.user.create({
        data: { name, email, role: "CUSTOMER", passwordHash, organizationId: org === null ? null : orgs[org].id },
      }),
    ),
  );

  await prisma.view.createMany({
    data: [
      { title: "Your unsolved tickets", position: 0, conditions: JSON.stringify({ status: ["NEW", "OPEN", "PENDING", "ON_HOLD"], assignee: "me" }) },
      { title: "Unassigned tickets", position: 1, conditions: JSON.stringify({ status: ["NEW", "OPEN"], assignee: "unassigned" }) },
      { title: "All unsolved tickets", position: 2, conditions: JSON.stringify({ status: ["NEW", "OPEN", "PENDING", "ON_HOLD"] }) },
      { title: "Urgent & high priority", position: 3, conditions: JSON.stringify({ status: ["NEW", "OPEN", "PENDING"], priority: ["URGENT", "HIGH"] }) },
      { title: "SLA breached", position: 4, conditions: JSON.stringify({ slaBreached: true }) },
      { title: "Pending tickets", position: 5, conditions: JSON.stringify({ status: ["PENDING"] }) },
      { title: "Recently solved", position: 6, conditions: JSON.stringify({ status: ["SOLVED"] }) },
    ],
  });

  await prisma.macro.createMany({
    data: [
      {
        title: "Ask for more details",
        description: "Request reproduction steps and set to pending",
        body: "Hi {{requester.first_name}},\n\nThanks for reaching out! Could you share a few more details so we can investigate?\n\n- Steps to reproduce\n- What you expected to happen\n- Any screenshots or error messages\n\nBest,\n{{agent.name}}",
        actions: JSON.stringify({ status: "PENDING", addTags: ["needs_info"] }),
        createdById: admin.id,
      },
      {
        title: "Close and thank",
        description: "Solve the ticket with a friendly sign-off",
        body: "Hi {{requester.first_name}},\n\nGlad we could help! I'm marking this request as solved — just reply if anything else comes up.\n\nCheers,\n{{agent.name}}",
        actions: JSON.stringify({ status: "SOLVED" }),
        createdById: admin.id,
      },
      {
        title: "Escalate to Technical",
        description: "Hand off to tier 2 with an internal note",
        body: "Escalating to the Technical team for deeper investigation.",
        actions: JSON.stringify({ groupId: technical.id, assigneeId: null, priority: "HIGH", addTags: ["escalated"], public: false }),
        createdById: admin.id,
      },
      {
        title: "Refund processed",
        description: "Confirm a refund and solve",
        body: "Hi {{requester.first_name}},\n\nYour refund has been processed and should appear on your statement within 5–10 business days.\n\nBest,\n{{agent.name}}",
        actions: JSON.stringify({ status: "SOLVED", groupId: billing.id, addTags: ["refund"] }),
        createdById: admin.id,
      },
      {
        title: "Take it",
        description: "Assign to me and open",
        body: "",
        actions: JSON.stringify({ assigneeId: "me", status: "OPEN" }),
        createdById: admin.id,
      },
    ],
  });

  await prisma.trigger.createMany({
    data: [
      {
        title: "Route billing requests to Billing",
        position: 0,
        event: "created",
        conditions: JSON.stringify([{ field: "subject", operator: "contains", value: "invoice" }]),
        actions: JSON.stringify([
          { type: "set", field: "groupId", value: billing.id },
          { type: "add_tags", value: "billing" },
        ]),
      },
      {
        title: "Route refund requests to Billing",
        position: 1,
        event: "created",
        conditions: JSON.stringify([{ field: "comment", operator: "contains", value: "refund" }]),
        actions: JSON.stringify([
          { type: "set", field: "groupId", value: billing.id },
          { type: "add_tags", value: "billing refund" },
        ]),
      },
      {
        title: "Escalate outages to urgent",
        position: 2,
        event: "created",
        conditions: JSON.stringify([{ field: "comment", operator: "contains", value: "down" }]),
        actions: JSON.stringify([
          { type: "set", field: "priority", value: "URGENT" },
          { type: "set", field: "groupId", value: technical.id },
          { type: "add_tags", value: "outage" },
          { type: "internal_note", value: "Possible outage reported — check the status page before replying." },
        ]),
      },
      {
        title: "Auto-acknowledge new requests",
        position: 3,
        event: "created",
        conditions: JSON.stringify([{ field: "channel", operator: "is_not", value: "AGENT" }]),
        actions: JSON.stringify([
          {
            type: "public_reply",
            value: "Hi {{requester.first_name}}, thanks for contacting us! We've received your request (#{{ticket.id}}) and a member of our team will get back to you shortly.",
          },
        ]),
      },
    ],
  });

  // Knowledge base
  const categories = await Promise.all(
    [
      ["Getting started", "Set up your account and learn the basics", "rocket"],
      ["Account & billing", "Plans, invoices, payments and refunds", "credit-card"],
      ["Troubleshooting", "Fix common problems quickly", "wrench"],
      ["Integrations", "Connect Opendesk with your favorite tools", "plug"],
    ].map(([name, description, icon], i) => prisma.category.create({ data: { name, description, icon, position: i } })),
  );
  const articles: [number, string, string][] = [
    [0, "Creating your account", "## Sign up\n\n1. Go to the sign-up page.\n2. Enter your name, email and a password with at least 8 characters.\n3. Confirm and you're in!\n\n> Tip: use your work email so you're automatically linked to your organization."],
    [0, "Submitting your first request", "You can contact support from the **Submit a request** page. Describe your issue clearly and include:\n\n- What you were trying to do\n- What happened instead\n- Screenshots if possible\n\nYou'll get a confirmation and can follow progress under **My requests**."],
    [0, "Understanding ticket statuses", "| Status | Meaning |\n| --- | --- |\n| New | We haven't looked at it yet |\n| Open | An agent is working on it |\n| Pending | We're waiting on a reply from you |\n| Solved | We believe the issue is resolved |\n\nReplying to a solved request re-opens it automatically."],
    [1, "How to download an invoice", "Invoices are available under **Settings → Billing → Invoices**. Click any invoice to download a PDF copy. Invoices are generated on the first day of each billing cycle."],
    [1, "Requesting a refund", "We offer full refunds within 30 days of purchase. To request a refund, submit a request with the subject **Refund** and include your invoice number. Refunds take 5–10 business days to appear."],
    [1, "Changing your plan", "You can upgrade or downgrade at any time. Upgrades take effect immediately and are prorated; downgrades take effect at the end of the current billing period."],
    [2, "I can't log in", "If you can't sign in:\n\n1. Double-check your email address for typos.\n2. Reset your password from the sign-in page.\n3. Clear your browser cache and cookies.\n4. Try a private/incognito window.\n\nStill stuck? Submit a request and we'll help."],
    [2, "The app is slow or not loading", "Check our status page first. If everything is operational, try disabling browser extensions and make sure you're on a supported browser (latest Chrome, Firefox, Safari or Edge)."],
    [2, "Emails from support are going to spam", "Add **support@opendesk.local** to your contacts or safe-senders list. If you use a corporate mail filter, ask your IT team to allowlist our domain."],
    [3, "Connecting Slack", "Install the Slack app from **Settings → Integrations**, then choose a channel to receive ticket notifications. You can configure which events are posted."],
    [3, "Using the inbound email webhook", "Point your email provider's inbound webhook at `POST /api/inbound/email` with the `X-Inbound-Token` header. Emails become tickets, and replies containing `[#123]` in the subject are threaded onto ticket 123."],
    [3, "REST API overview", "Every feature in Opendesk is available through the REST API under `/api`. Authenticate with a bearer token obtained from `POST /api/auth/login`."],
  ];
  for (const [ci, title, body] of articles) {
    await prisma.article.create({
      data: { title, body, categoryId: categories[ci].id, authorId: pick(staff).id, published: true, views: Math.floor(rand() * 400), helpfulYes: Math.floor(rand() * 40), helpfulNo: Math.floor(rand() * 8) },
    });
  }
  await prisma.article.create({
    data: { title: "Draft: SSO setup guide", body: "Coming soon.", categoryId: categories[3].id, authorId: admin.id, published: false },
  });

  // Tickets
  const scenarios: { subject: string; body: string; type: string; group: number; tags: string; reply?: string; followup?: string }[] = [
    { subject: "Can't log in to my account", body: "I've tried resetting my password twice but I still get 'invalid credentials'.", type: "INCIDENT", group: 0, tags: "login", reply: "Sorry about that! I've cleared the lockout on your account — could you try again?", followup: "That worked, thank you!" },
    { subject: "Invoice shows the wrong amount", body: "My March invoice charged me for 12 seats but we only have 10.", type: "QUESTION", group: 1, tags: "billing invoice", reply: "Thanks for flagging — I'm checking the seat history now." },
    { subject: "Requesting a refund for duplicate charge", body: "I was charged twice this month. Please refund the duplicate.", type: "TASK", group: 1, tags: "billing refund", reply: "I can see the duplicate charge. I've issued a refund." },
    { subject: "Dashboard is down for our whole team", body: "Nobody on our team can load the dashboard since this morning. It's completely down.", type: "INCIDENT", group: 2, tags: "outage", reply: "We're investigating an issue with one of our database clusters. Updates to follow." },
    { subject: "How do I export my data?", body: "Is there a way to export all of our tickets to CSV?", type: "QUESTION", group: 0, tags: "export", reply: "Yes! You can use the REST API to export tickets. Here's a guide…" },
    { subject: "Slack integration stopped posting", body: "Our Slack channel hasn't received notifications since yesterday.", type: "PROBLEM", group: 2, tags: "integration slack" },
    { subject: "Feature request: dark mode", body: "Would love a dark mode for the agent workspace!", type: "TASK", group: 0, tags: "feature_request" },
    { subject: "Webhook returns 401", body: "Our inbound email webhook keeps returning 401 Unauthorized.", type: "INCIDENT", group: 2, tags: "api webhook", reply: "Make sure you're sending the X-Inbound-Token header with the correct value." },
    { subject: "Change billing email", body: "Please send future invoices to finance@ instead of me.", type: "TASK", group: 1, tags: "billing" },
    { subject: "App very slow on Firefox", body: "Loading the ticket list takes 10+ seconds on Firefox, fine on Chrome.", type: "PROBLEM", group: 2, tags: "performance" },
    { subject: "Add a new agent seat", body: "We need one more agent seat for our new hire starting Monday.", type: "TASK", group: 1, tags: "seats" },
    { subject: "Emails going to spam", body: "Customers say our support replies land in spam.", type: "QUESTION", group: 0, tags: "email deliverability" },
    { subject: "Two-factor authentication question", body: "Do you support hardware security keys for 2FA?", type: "QUESTION", group: 0, tags: "security" },
    { subject: "API rate limits", body: "What are the API rate limits for the Enterprise plan?", type: "QUESTION", group: 2, tags: "api" },
    { subject: "Upgrade to annual plan", body: "We'd like to switch to annual billing. What's the discount?", type: "QUESTION", group: 1, tags: "billing plan" },
  ];
  const statuses = ["NEW", "OPEN", "OPEN", "PENDING", "ON_HOLD", "SOLVED", "SOLVED", "CLOSED"];
  const priorities = ["LOW", "NORMAL", "NORMAL", "NORMAL", "HIGH", "URGENT"];
  const policies = Object.fromEntries((await prisma.slaPolicy.findMany()).map((p) => [p.priority, p]));
  const now = Date.now();

  for (let i = 0; i < 36; i++) {
    const s = scenarios[i % scenarios.length];
    const requester = pick(customers);
    let status = pick(statuses);
    const priority = s.tags.includes("outage") ? "URGENT" : pick(priorities);
    const createdAt = new Date(now - rand() * 13 * DAY - rand() * 10 * HOUR);
    const assignee = status === "NEW" ? null : rand() < 0.85 ? pick(staff) : null;
    if (!assignee && status !== "NEW") status = "OPEN";
    const policy = policies[priority];
    const hasReply = status !== "NEW" && Boolean(s.reply) && assignee;
    const firstRepliedAt = hasReply ? new Date(createdAt.getTime() + rand() * policy.firstReplyMinutes * 1.4 * 60_000) : null;
    const solved = status === "SOLVED" || status === "CLOSED";
    const solvedAt = solved ? new Date(Math.min(now, createdAt.getTime() + (1 + rand() * 48) * HOUR)) : null;
    const channel = pick(["WEB", "WEB", "EMAIL", "EMAIL", "AGENT", "API"]);

    const ticket = await prisma.ticket.create({
      data: {
        subject: s.subject,
        status,
        priority,
        type: s.type,
        channel,
        tags: s.tags,
        requesterId: requester.id,
        organizationId: requester.organizationId,
        assigneeId: assignee?.id ?? null,
        groupId: groups[s.group].id,
        createdAt,
        updatedAt: solvedAt ?? firstRepliedAt ?? createdAt,
        firstReplyDueAt: new Date(createdAt.getTime() + policy.firstReplyMinutes * 60_000),
        resolutionDueAt: new Date(createdAt.getTime() + policy.resolutionMinutes * 60_000),
        firstRepliedAt,
        solvedAt,
        satisfaction: solved && rand() < 0.7 ? (rand() < 0.85 ? "GOOD" : "BAD") : null,
      },
    });
    await prisma.comment.create({ data: { ticketId: ticket.id, authorId: requester.id, body: s.body, public: true, via: channel, createdAt } });
    await prisma.ticketEvent.create({ data: { ticketId: ticket.id, actorId: requester.id, field: "created", toValue: channel, createdAt } });
    if (hasReply && firstRepliedAt) {
      await prisma.comment.create({
        data: { ticketId: ticket.id, authorId: assignee!.id, body: `Hi ${requester.name.split(" ")[0]},\n\n${s.reply}\n\nBest,\n${assignee!.name}`, public: true, createdAt: firstRepliedAt },
      });
      if (rand() < 0.4) {
        await prisma.comment.create({
          data: { ticketId: ticket.id, authorId: assignee!.id, body: "Internal: checked logs, looks related to last week's deploy.", public: false, createdAt: new Date(firstRepliedAt.getTime() + 5 * 60_000) },
        });
      }
      if (s.followup && solved) {
        await prisma.comment.create({
          data: { ticketId: ticket.id, authorId: requester.id, body: s.followup, public: true, createdAt: new Date(firstRepliedAt.getTime() + HOUR) },
        });
      }
    }
    if (assignee) {
      await prisma.ticketEvent.create({
        data: { ticketId: ticket.id, actorId: assignee.id, field: "assigneeId", toValue: String(assignee.id), createdAt: new Date(createdAt.getTime() + 60_000) },
      });
    }
    if (status !== "NEW") {
      await prisma.ticketEvent.create({
        data: { ticketId: ticket.id, actorId: assignee?.id ?? admin.id, field: "status", fromValue: "NEW", toValue: status, createdAt: solvedAt ?? new Date(createdAt.getTime() + 2 * 60_000) },
      });
    }
  }

  console.log("Seeded Opendesk demo data.");
  console.log("  Admin:    admin@opendesk.local / password123");
  console.log("  Agent:    sam@opendesk.local / password123");
  console.log("  Customer: alice@acme.com / password123");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
