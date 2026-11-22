# Opendesk

An open-source customer service platform inspired by Zendesk: a ticketing workspace for agents, a self-service Help Center for customers, and admin tools for automation and SLAs.

## Features

**Agent workspace**
- Dashboard: open/unassigned tickets, SLA breaches, median first reply, CSAT, 14-day volume, status/priority/channel/workload breakdowns.
- Ticket views (saved filters with live counts), full-text search, filters, sorting, pagination and bulk edits.
- Ticket page: public replies and internal notes (Markdown), "submit as" status, macros, status/priority/type/group/assignee/tags, SLA targets, requester context and a full audit trail.
- Customers and organizations with profiles and ticket history.
- Knowledge base editor with Markdown preview, categories and drafts.

**Admin**
- Team members and roles (admin / agent), groups, views, macros, triggers, SLA policies and branding.
- Triggers: `if all conditions match → run actions` on ticket create/update (set fields, add/remove tags, public reply, internal note) with `{{requester.first_name}}`-style placeholders.

**Help Center**
- Public knowledge base with categories, search, related articles and "was this helpful?" voting.
- Submit a request (with article suggestions while typing), My requests, replies, and satisfaction rating on solved tickets.

**Channels**
- Web form, agent-created tickets and an inbound email webhook. Email subjects containing `[#123]` thread onto ticket 123.

## Stack

- `server/` — Node 20, Express, TypeScript, Prisma (SQLite by default; switch `provider` to `postgresql` for production), JWT auth, Zod, Vitest + Supertest.
- `web/` — React 18, Vite, Tailwind CSS, TanStack Query, React Router.

## Getting started

```bash
npm install
cp server/.env.example server/.env
npm run db:setup   # creates the SQLite DB and loads demo data
npm run dev        # API on :4000, web on :5173
```

Open http://localhost:5173. Demo accounts (password `password123`):

| Role | Email |
| --- | --- |
| Admin | admin@opendesk.local |
| Agent | sam@opendesk.local |
| Customer | alice@acme.com |

Other scripts: `npm test` (API tests), `npm run typecheck`, `npm run build && npm start` (serves the built web app from the API on :4000).

## Inbound email

Point your email provider's inbound-parse webhook (or a small adapter) at `POST /api/inbound/email` with header `X-Inbound-Token: $INBOUND_EMAIL_TOKEN` and a JSON body:

```json
{ "from": "jane@example.com", "name": "Jane", "subject": "Help with export", "text": "..." }
```
