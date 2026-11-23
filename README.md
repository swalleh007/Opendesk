# Opendesk

An open-source customer service platform inspired by Zendesk: a ticketing workspace for agents, a self-service Help Center for customers, and admin tools for automation and SLAs.

## Zendesk-style experience
- Dense, scan-friendly ticket views with saved views, bulk actions, pagination and SLA indicators.
- Three-pane ticket workspace: ticket properties, threaded replies, and requester/context details.
- Public replies and internal notes, macros, submit-as statuses, ticket audit history and satisfaction ratings.
- A Guide-style Help Center with category browsing, search, popular articles, requests and appointments.
- Centralized Zendesk-style administration for people, groups, views, macros, triggers, SLA and branding.
- Expanded admin settings for account identity, time zone, language, public request access and Help Center branding.

## Features

**Agent workspace**
- Dashboard: open/unassigned tickets, SLA breaches, median first reply, CSAT, 14-day volume, status/priority/channel/workload breakdowns.
- Ticket views (saved filters with live counts), full-text search, filters, sorting, pagination and bulk edits.
- Ticket page: public replies and internal notes (Markdown), "submit as" status, macros, status/priority/type/group/assignee/tags, SLA targets, requester context and a full audit trail.
- Customers and organizations with profiles and ticket history.
- Knowledge base editor with Markdown preview, categories and drafts.
- Proactive AI customer agent for website chat: gathers missing details, answers from published policies and anonymized resolved-ticket precedents, schedules a 24-hour check-in when details are pending, books selected appointment slots, and routes risky or uncertain requests to the human Support queue.

**Admin**
- Team members and roles (admin / agent), groups, views, macros, triggers, SLA policies and branding.
- Triggers: `if all conditions match → run actions` on ticket create/update (set fields, add/remove tags, public reply, internal note) with `{{requester.first_name}}`-style placeholders.

**Help Center**
- Public knowledge base with categories, search, related articles and "was this helpful?" voting.
- Submit a request (with article suggestions while typing), My requests, replies, and satisfaction rating on solved tickets.
- Book 30-minute support appointments, choose an agent, view availability, and cancel or manage appointments.
- Schedule proactive customer follow-ups from the agent workspace, with personalized placeholders and automatic delivery.

**Channels**
- Web form, agent-created tickets and an inbound email webhook. Email subjects containing `[#123]` thread onto ticket 123.
- Provider-neutral website, application, WhatsApp and SMS webhooks turn incoming conversations into tickets.
- Configure channel connections in Admin → Channels, including enabled/disabled state, endpoint examples and copy-ready integration snippets.
- Website connections generate a public-key `<script>` embed, enforce an allowed-origin list, and provide a rate-limited support request widget.
- Website chat can enable the AI customer agent from Admin → Settings. The model stays on the local Ollama server; the agent retrieves relevant published articles and redacted staff resolutions instead of training model weights on raw tickets.
- Browser-based application connections also generate an embeddable `<script>` support widget with app-specific public keys and an allowed-origin list.
- Native Android (Jetpack Compose) and iOS (SwiftUI) chat SDKs provide ready-to-use chat views, conversation history, replies and token-scoped sessions. See [Android SDK](./sdk/android/README.md) and [iOS SDK](./sdk/ios/README.md).
- Application, WhatsApp, SMS and email integrations use server-side webhook examples authenticated with `INBOUND_CHANNEL_TOKEN` (or `INBOUND_EMAIL_TOKEN` for email); do not expose tokens in browser code.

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

## Local Copilot

Copilot uses [Ollama](https://ollama.com/) on the same machine as the API server. Install and start Ollama, then download the default model:

```bash
ollama pull llama3.2:3b
```

Set `COPILOT_MODEL` in `server/.env` to another locally installed Ollama model if desired. The API only connects to a loopback Ollama address; prompts are sent to that local model and are not sent to a hosted AI service.

Admins can enable the customer-facing agent and add approved policies, terms, and escalation boundaries in Admin → Settings. Published Help Center articles and privacy-scrubbed solutions from matching solved tickets are retrieved as context. The agent asks customers for missing details, can schedule one follow-up when information is pending, and offers real appointment slots that customers explicitly select before booking. Requests for a human, safety-sensitive topics, unsupported actions, invalid model responses, and model outages are routed to an open ticket in the Support group. The website widget uses the connection's allowed-origin list and is rate limited. Customer-facing AI is currently enabled for website widgets; other channels continue to create tickets using their existing integrations.

## Inbound email

Point your email provider's inbound-parse webhook (or a small adapter) at `POST /api/inbound/email` with header `X-Inbound-Token: $INBOUND_EMAIL_TOKEN` and a JSON body:

```json
{ "from": "jane@example.com", "name": "Jane", "subject": "Help with export", "text": "..." }
```
