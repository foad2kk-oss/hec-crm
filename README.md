# HEC AI Business Development CRM

AI-powered CRM for an engineering consulting office in Saudi Arabia: manages leads, discovers new industrial
investment opportunities with AI, tracks meetings, and helps convert prospects into clients. Arabic-first RTL UI
with an English toggle, dark mode.

## Stack

- **Next.js 14** (App Router) + TypeScript + Tailwind CSS, deployed on **Vercel**
- **Neon** (serverless Postgres) via `@neondatabase/serverless` — no inactivity pausing on the free plan
- Own authentication: email + password (bcrypt) with a signed JWT session cookie (`jose`)
- **OpenAI / Anthropic**: lead scoring, AI Lead Discovery agent, AI Assistant, AI search
- **Google Calendar + Gmail APIs** (optional, per-user "Connect Google" in Settings)
- Radix UI + Tailwind components, `@dnd-kit` (pipeline), `recharts` (dashboard), `jspdf` / `xlsx` (exports)

## Architecture notes

- The browser never talks to the database. Every read/write goes through `app/api/*` routes, which check the
  session (`lib/auth/server.ts`) and run parameterized SQL (`lib/db.ts`).
- Who may do what: any signed-in user can read/write; **deleting** clients, meetings, tasks, documents and
  attachments is limited to `admin` / `manager` roles (enforced in the API routes).
- Files (attachments and generated PDFs) are stored in the `files` table (`bytea`), capped at 3 MB each.
  Neon's free tier has 0.5 GB of storage, so this suits PDFs/contracts, not large media.
- Notifications refresh by polling every 30 s (no websocket service needed).
- Dashboard numbers come from SQL views defined in `neon/schema.sql`.

## Setup

1. **Create a Neon project** at [neon.com](https://neon.com). Either copy the connection string
   (Dashboard → Connect) into `.env.local`, or use the Neon CLI, which writes `DATABASE_URL` /
   `DATABASE_URL_UNPOOLED` for you:
   ```bash
   npm i -g neon@latest
   neon login
   neon init -y --org-id <org> --project-id <project> --branch production --services postgres
   neon deploy          # pulls the env vars into .env.local
   ```
2. `cp .env.example .env.local` (if you didn't use the CLI) and set `AUTH_SECRET` (`openssl rand -hex 32`)
   and your AI key(s). The maintenance scripts prefer `DATABASE_URL_UNPOOLED`; the app uses the pooled
   `DATABASE_URL`.
3. Create the tables and your first user:
   ```bash
   npm install
   npm run db:apply                                   # applies neon/schema.sql
   npm run db:user -- you@example.com "Your Name" admin "a-strong-password"
   ```
4. `npm run dev` and sign in at http://localhost:3000.

### Migrating from the old Supabase deployment

Keep the old `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`, then:

```bash
npm run db:apply
npm run db:migrate   # copies every table (same UUIDs); prints a temporary password for each user
```

Sign in with the temporary password and change it under **Settings → Change password**. Google
connections are not copied; reconnect from Settings.

## AI features

Set **either** `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` (`AI_PROVIDER` picks the default). Used by lead scoring, the
assistant, decision-maker search, AI search and lead discovery. If the provider's balance runs out, the UI shows a
clear billing message instead of failing silently.

### Lead discovery engines (cost)

*Run discovery now* runs the **next batch** of queries (`DISCOVERY_BATCH_SIZE`, default 8, out of ~39) and continues
from there on the next click, so repeated clicks cycle through every source.

| Engine | When it is used | Cost |
|---|---|---|
| **Free** — Tavily search + Groq (or Gemini) extraction | `TAVILY_API_KEY` plus `GROQ_API_KEY` or `GEMINI_API_KEY` |
| **Low-cost** — Tavily search + `gpt-4o-mini` extraction | `TAVILY_API_KEY` + `OPENAI_API_KEY`, no free extractor | about 0.4 cent per click | $0 within the free tiers (Tavily: 1,000 searches/month, no card) |
| **OpenAI** `web_search` | otherwise, if `OPENAI_API_KEY` is set | paid; the UI asks for confirmation first |

A badge next to the button shows which engine will run. On Gemini's free tier Google may use prompts to improve its
products — only public search snippets are sent, never CRM data. If a free quota is hit mid-run, the run stops early
and keeps whatever it already found.

## Google Calendar / Gmail (optional)

1. Google Cloud Console → create an OAuth client (Web application); enable the Calendar and Gmail APIs.
2. Authorized redirect URI: `<NEXT_PUBLIC_APP_URL>/api/google/callback`.
3. Put `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` in the environment.
4. Each user clicks **Settings → Connect Google account**. Refresh tokens are stored server-side in
   `google_tokens` and never sent to the browser.

## Scheduled jobs

`POST /api/cron/daily-briefing` and `POST /api/leads/discover` accept `Authorization: Bearer $CRON_SECRET`.
Trigger them from any scheduler (e.g. a GitHub Actions `schedule:` workflow that `curl`s your Vercel URL).

## Deployment (Vercel)

Set the variables from `.env.example` in the Vercel project (at least `DATABASE_URL`, `AUTH_SECRET`,
`NEXT_PUBLIC_APP_URL`, and your AI key), then deploy. Vercel functions run in `iad1` by default, so pick Neon's
**AWS US East** region to keep latency low.

## Known limitations

- **Arabic PDF shaping:** `lib/pdf.ts` uses jsPDF's built-in fonts, which don't reshape Arabic glyphs. Embed a
  Unicode Arabic font (e.g. Amiri) via `doc.addFont()` for production-quality Arabic PDFs.
- **Meetings** are a list view (upcoming/past), not a month/week calendar grid.
- **Search** is substring matching (`ILIKE`), not full-text.
