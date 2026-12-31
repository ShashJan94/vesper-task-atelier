# Vesper — task atelier for developers

Prototype for IU **DLBCSPSE01 — Project: Software Engineering, Task 1**: a unique task-management system for software developers.
Zero external dependencies: Node ≥ 22.5 (`node:http`, built-in `node:sqlite`) + a vanilla ES-module SPA with a custom "Gothic Iconic" design system.

- **Project report:** [`REPORT.md`](REPORT.md) (delivered status, architecture, security, evidence, limitations)
- Plan and trade-offs: [`docs/PLAN.md`](docs/PLAN.md)
- Design system contract: [`docs/DESIGN.md`](docs/DESIGN.md)
- Report outline (IU chapters mapped to evidence): [`docs/REPORT_OUTLINE.md`](docs/REPORT_OUTLINE.md)
- Requirements traceability: [`docs/traceability.json`](docs/traceability.json)
- Recorded metrics: [`docs/metrics/METRICS.md`](docs/metrics/METRICS.md) · screenshots in `docs/metrics/screenshots/`

## Run it

```bash
node scripts/seed.mjs        # ONLY the first time: creates data/vesper.db and loads 10 weeks of fixture work
node src/server/server.mjs   # http://127.0.0.1:4173
```

**The database persists.** `data/vesper.db` (SQLite, WAL) is the live database; the server runs pending migrations at start. Restarting with `node src/server/server.mjs` (or `npm start`) keeps every change you made. `node scripts/seed.mjs` is a no-op once the database has users. Use `node scripts/seed.mjs --reset` only when you want to wipe your data and restore the demo fixture; it also works while the server is running.

**Seeded fixture vs live data.** On first seed the database is filled with a deterministic ten-week history (6 members, 2 projects, 104 tasks, ~480 journal events, ~530 Vigil sessions) so the dashboards have something to show. That is the only "dummy" part: every screen reads and writes the live SQLite database — creating a task, moving it, lighting a Vigil, inviting a member, changing a role or suspending a seat all persist and are journaled in the audit log. Nothing is hard-coded in the UI.

Open http://127.0.0.1:4173 and sign in as the seeded administrator:

| Seat | Email | Role |
|---|---|---|
| Ada Vex | `admin@vesper.dev` | admin |
| Mara Crowe | `mara@vesper.dev` | maintainer |
| Ivo Sable / Nadia Rook / Tobias Wren | `ivo@` / `nadia@` / `tobias@vesper.dev` | developer |
| Elena Hart | `elena@vesper.dev` | viewer |

All seeded seats share the password `vesper-gothic-2026` (override with `SEED_ADMIN_PASSWORD`). Environment variables: `PORT`, `HOST`, `VESPER_DB`, `PUBLIC_URL`, `COOKIE_SECURE`. No `npm install` is needed.

## What it does

- **Verified membership only.** No self-registration. An administrator adds a member by email and role; the system issues a single-use, 72-hour, revocable invitation link. If SMTP is configured (`SMTP_*` in `.env`) the invitation is e-mailed immediately and the delivery receipt is stored on the outbox row; otherwise the letter stays queued in the Outbox, where the admin can Copy link, Open a mail draft, or press **Send now** once SMTP is configured. Accepting the link proves the mailbox, verifies the email, and lets the member set a password (scrypt hash). Sign-in uses an opaque session cookie (HttpOnly, SameSite=Lax, 12 h, server-side revocation) and is rate-limited.
- **Four roles, one policy table** (`src/server/middleware/rbac.mjs`): admin → maintainer → developer → viewer, enforced on every endpoint; developers may only mutate tasks they reported or are assigned; the last active admin cannot be demoted or suspended; suspension revokes sessions.
- **Work items with a guarded workflow**: backlog → ready → in progress → review → done, with a blocked detour and a guarded reopen; every transition is validated, timestamped and journaled in `task_events`.
- **Vigil (the unique feature)**: timed focus runs on a task in progress, with an interruption counter. Flow efficiency and estimate-vs-actual are derived from Vigil telemetry — Vesper's answer to the "intentions" problem in the course literature.
- **Dashboards**: KPI tiles with 28-day deltas, burn-up (scope vs completed), cumulative flow, created-vs-completed comparison, cycle/lead time by member, estimate-vs-actual scatter, WIP aging, Vigil telemetry, priority mix, and an auto-written "What the numbers say" panel.
- **Governance**: outbox, audit log, member administration.

### Screens

`#/login` · `#/invite?token=…` · `#/dashboard` · `#/board` · `#/tasks` · `#/tasks/:id` · `#/vigil` · `#/members` (admin) · `#/outbox` (admin) · `#/audit` (admin)

## Detailed user guide

A complete walkthrough from a clean checkout to a working team portal. Commands are run from the repository root.

### 1. Prerequisites and first start

1. Install **Node.js 22.5 or newer** (24 LTS recommended) and check it: `node --version`.
2. Seed the database **once** (creates `data/vesper.db` and fills it with a 10-week demo history: 6 members, 2 projects, 104 tasks, ~480 journal events, ~530 Vigil sessions):
   ```bash
   node scripts/seed.mjs
   ```
   Re-running it is a no-op once the database has users. `node scripts/seed.mjs --reset` wipes the rows and restores the fixture — it is safe while the server is running.
3. Start the server:
   ```bash
   node src/server/server.mjs
   ```
   You should see it listening on `http://127.0.0.1:4173`. Open that address in a browser.
4. Sign in on the login screen ("Enter the atelier") with the seeded administrator `admin@vesper.dev` / `vesper-gothic-2026`. Every seeded seat uses the same password: `admin@` (admin), `mara@` (maintainer), `ivo@`, `nadia@`, `tobias@` (developer), `elena@` (viewer) — all `@vesper.dev`.

### 2. Roles at a glance

| Role | What they can do |
|---|---|
| `admin` | Everything: members, invitations, outbox, audit log, all task edits and transitions |
| `maintainer` | Manage projects, create and edit any task, move any task through the workflow |
| `developer` | Create tasks and edit/move only the tasks they reported or are assigned to; run their own Vigils |
| `viewer` | Read-only: dashboards, board, task list and task details |

The last active administrator can never be demoted or suspended, so the workspace cannot lock itself out.

### 3. Invite a member and accept the invitation (admin → new member)

1. As an admin open **Members** (`#/members`, "Members & Roles").
2. In **Add a member** ("Summon") enter the person's e-mail address and pick a role, then submit. Vesper issues a single-use invitation link valid for 72 hours and records it in the **Invitations** table on the same page.
3. Deliver the link in one of three ways:
   - **Automatic:** if SMTP is configured in `.env` (see §9), the letter is sent immediately and its delivery receipt is stored on the outbox row.
   - **Outbox:** open **Outbox** (`#/outbox`, "The Ravenry") — every queued invitation is shown as the exact letter. Use **Copy** to copy the single-use link, **Open** to open it directly, **Draft** to compose it in your mail app, or **Send now** to attempt SMTP delivery from there.
   - **Row actions:** **Resend** revokes the old link and issues a new one; **Revoke** invalidates it immediately.
4. The invitee opens the link (`#/invite?token=…`), enters their name, chooses a password (at least 10 characters including a digit), repeats it, and accepts. This proves they control the mailbox (the account becomes active and verified) and signs them in.

### 4. Raise and move work (all non-viewer roles)

1. **Tasks** (`#/tasks`, "Task Ledger") lists all work with filters for search text, project, stage and assignee. **Raise a task** opens the creation form: project, title, type, priority (P0–P3), estimate in hours, assignee, due date and description.
2. **Board** (`#/board`, "Board of Works") shows columns per stage; each card has a move control for every allowed next stage.
3. **Task detail** (`#/tasks/:id`) shows the brief, the full event journal ("The Chronicle"), properties, and **The Rite / Advance the work** — the list of legal transitions. **Edit task** changes title, type, priority, assignee, due date and description.
4. The workflow is guarded — only these moves are accepted:

   | From | Allowed to |
   |---|---|
   | backlog | ready |
   | ready | in_progress, backlog |
   | in_progress | review, blocked, done |
   | review | done, in_progress |
   | blocked | in_progress, ready |
   | done | in_progress (guarded reopen) |

   Every transition is timestamped and journaled; invalid moves are rejected with a message naming the allowed targets.

### 5. Light a Vigil (the unique feature)

A Vigil is a timed focus run on a task that is **in progress**.

1. Open **Vigil** (`#/vigil`) or the Focus panel on any `in_progress` task detail.
2. Pick the task, choose the intended length in minutes ("Length"), and press **Start / Light a Vigil**. Only one Vigil can burn per user at a time.
3. Whenever you are pulled away, press **Interruptions** ("Interruptions are logged") — each pull-away is counted.
4. Press **End Vigil** to stop. The session records actual duration, planned duration and interruption count; the task page keeps the Vigil history and shows logged focus against the estimate.
5. Analytics derived from Vigils: total focus hours (dashboard KPI), flow efficiency (uninterrupted share) and estimate accuracy (actual vs estimated hours).

### 6. Read the dashboards

Open **Dashboard** (`#/dashboard`, "The Watch"). Filter by **Project** and choose the **Window** (4, 8, 12 or 26 weeks); the baseline for deltas is the previous 4-week period.

- **KPI tiles:** throughput (28 days) with delta; median cycle time; median lead time; work in progress against the WIP limit; Vigil focus hours (28 days); estimate accuracy — each shows direction of change against the prior period.
- **Burn-up (Flow):** cumulative scope line against completed work. Lines diverging = scope growing faster than delivery.
- **Cumulative flow:** work distribution across stages over time; widening bands reveal bottlenecks.
- **Created vs completed (Comparison):** per-week arrivals against completions. Weeks where created out-tops completed add to the backlog; two consecutive weeks is a signal to act.
- **Cycle and lead time by member:** median cycle time per person, side by side.
- **Estimate vs actual scatter:** each completed task plotted estimate (x) vs actual (y); points above the diagonal were underestimated.
- **WIP aging:** how long in-progress items have been open; the 11+ days bucket is highlighted.
- **Priority mix** and **status distribution:** where the portfolio sits right now.
- **What the numbers say:** auto-written summary of the current signals.

### 7. Administer members, roles and audit

- **Members** (`#/members`): change a role from the row's role selector (applies immediately), **Suspend** a member (revokes their sessions and blocks sign-in) or **Reactivate** them. The role capability table ("Rights") is shown in-page.
- **Audit** (`#/audit`, "The Watchlog"): every sign-in attempt, invitation event, role/suspension change, task transition and admin action, newest first, with actor and timestamp.

### 8. Persistence, reset and configuration

`data/vesper.db` is the live database (SQLite, WAL); schema migrations run automatically at start-up. Restarting the server keeps all data.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` / `HOST` | `4173` / `127.0.0.1` | Listen address |
| `VESPER_DB` | `./data/vesper.db` | SQLite file path |
| `PUBLIC_URL` | `http://127.0.0.1:4173` | Base URL used in invitation links |
| `COOKIE_SECURE` | `0` | Set to `1` behind HTTPS so the session cookie gets the `Secure` attribute |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | `admin@vesper.dev` / `vesper-gothic-2026` | Bootstrap admin used by `scripts/seed.mjs` |

Variables can be exported in the shell or placed in `.env` at the repository root (loaded automatically at start-up; copy `.env.example` as a template). `.env` and `data/*.db*` are git-ignored.

To wipe everything and start from the demo fixture again: `node scripts/seed.mjs --reset`.

### 9. Enable real invitation e-mail (optional)

Without SMTP the Outbox *is* the mailbox and everything works. To send real mail, copy `.env.example` to `.env`, fill in:

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=0        # 1 = implicit TLS on port 465; 0 = plain + STARTTLS
SMTP_USER=you@gmail.com
SMTP_PASS=<app password>
MAIL_FROM=you@gmail.com
```

Restart the server. New invitations are mailed automatically; previously queued letters in the Outbox grow a **Send now** button. Failed attempts store the SMTP error on the outbox row and can be retried. (Gmail requires an app password, not your account password.) The bundled dependency-free SMTP client is in `src/server/lib/mailer.mjs`; verify it locally with `node scripts/smtp-check.mjs`.

### 10. Run the QA suite safely

The test scripts talk to a running server. To avoid polluting your real database, run them against a throwaway one:

```bash
VESPER_DB=./data/qa.db PORT=4179 node scripts/seed.mjs
VESPER_DB=./data/qa.db PORT=4179 node src/server/server.mjs
# in another terminal:
node scripts/smoke.mjs http://127.0.0.1:4179
node scripts/uitest.mjs http://127.0.0.1:4179     # needs Chrome or Edge installed; creates data
node scripts/visual.mjs http://127.0.0.1:4179     # writes screenshots to docs/metrics/screenshots/
```

`node scripts/smtp-check.mjs` needs no running server (it starts its own fake SMTP listener). `node scripts/metrics.mjs` starts its own isolated QA instance and refreshes `docs/metrics/`.

### 11. Troubleshooting

- **`node:sqlite` not found / syntax errors on start** — Node is older than 22.5; install Node 24 LTS.
- **`EADDRINUSE` on 4173** — another Vesper instance is running, or set `PORT=4174`.
- **Forgot the admin password** — run `node scripts/seed.mjs --reset` to restore the seeded seats and `vesper-gothic-2026`.
- **"Too many attempts" on sign-in** — login is throttled to 6 attempts per 10 minutes per IP+email; wait or restart the server (the limiter is in-memory).
- **403 on a save or move** — your role does not allow it (developers may only change tasks they reported or are assigned to), or the CSRF header is missing (the UI sends it automatically; direct API calls must include `X-Requested-With: vesper`).
- **Invitation link says expired or revoked** — links last 72 hours and are single-use; press **Resend** in Members or the Outbox to issue a fresh one.
- **No e-mail arrived** — check the Outbox row's delivery status and error; without SMTP use **Copy** or **Draft** on the letter.
- **Dashboard looks empty for a new project** — metrics are derived from task history; a freshly created project shows data only after tasks move through the workflow and Vigils are logged.

## Scripts

| Command | Purpose |
|---|---|
| `node scripts/seed.mjs [--reset]` | deterministic fixture: 6 members, 2 projects, 104 tasks, ~480 events, ~530 focus sessions; `--reset` clears rows in place (safe while the server runs) |
| `node scripts/smoke.mjs [url]` | 42 end-to-end API acceptance tests (auth, invitations, RBAC, workflow, Vigil, metrics, audit) → `docs/metrics/smoke.json` |
| `node scripts/uitest.mjs [url]` | 12 real-click UI steps in headless Chrome/Edge: sign-in, raise task, board move, transition, Vigil, edit, invite form, accept invite, role change, suspend, audit → `docs/metrics/uitest.json`. Run against a throwaway database, it creates data |
| `node scripts/smtp-check.mjs` | starts a local fake SMTP server and proves invitation delivery, failure recording and retry → `docs/metrics/smtp-check.json` |
| `node scripts/visual.mjs [url]` | headless Chrome/Edge over CDP: walks every screen and writes 12 screenshots at 1440/768/390 px → `docs/metrics/screenshots/` |
| `node scripts/metrics.mjs` | SLOC, structure, requirement coverage, test roll-up, API latency (isolated QA instance) → `docs/metrics/metrics.json`, `METRICS.md` |
| `node scripts/fetch-fonts.mjs` | re-download self-hosted OFL fonts |

## Layout

```
src/server/   server.mjs · config.mjs · db/ (database.mjs, migrations/001_init.sql) · lib/ · middleware/ · modules/{auth,users,invitations,projects,tasks,focus,metrics,outbox,audit}
src/web/      index.html · app.js (router/shell) · api.js · store.js · ui.js · charts.js (SVG) · icons.js · format.js · views/ · styles/ · fonts/ · assets/
scripts/      seed · smoke · uitest · smtp-check · visual (+ cdp.mjs) · metrics · fetch-fonts
docs/         PLAN.md · DESIGN.md · REPORT_OUTLINE.md · traceability.json · metrics/
data/         vesper.db (git-ignored)
```

## API

All API routes are JSON under `/api`. Mutating requests require `X-Requested-With: vesper` (CSRF gate) and a session cookie. Errors are `{ "error": { code, message, fields? } }`.

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me` · `POST /api/auth/accept-invite` |
| Invitations (admin) | `GET /api/invitations` · `POST /api/invitations` · `POST /api/invitations/:id/resend` · `DELETE /api/invitations/:id` · public `GET /api/invitations/lookup?token=` |
| Members (admin) | `GET /api/users` · `PATCH /api/users/:id` · `GET /api/directory` |
| Projects | `GET /api/projects` · `POST /api/projects` · `GET /api/projects/:id` |
| Tasks | `GET /api/tasks?project&status&assignee&type&q` · `POST /api/tasks` · `GET /api/tasks/:id` · `PATCH /api/tasks/:id` · `POST /api/tasks/:id/transition` |
| Vigil | `POST /api/tasks/:id/focus/start` · `POST /api/focus/:id/interrupt` · `POST /api/focus/:id/stop` · `GET /api/focus/active` · `GET /api/focus/recent` |
| Metrics | `GET /api/metrics/overview?weeks=4..26&project=` |
| Governance | `GET /api/outbox` · `POST /api/outbox/:id/deliver` · `GET /api/audit?limit=` · `GET /api/health` |

## Security notes for the report (Ch. 3.4)

- Passwords: `scrypt` (N=16384) with a per-user 16-byte salt, compared with `timingSafeEqual`; policy ≥ 10 chars with a letter and a digit.
- Sessions: 256-bit random token in an `HttpOnly; SameSite=Lax` cookie; only its SHA-256 is stored; 12 h expiry; revocable; revoked on suspension.
- CSRF: SameSite=Lax + required `X-Requested-With: vesper` header on every mutating call; no CORS headers are ever sent.
- Headers: CSP `default-src 'self'` (no inline script/style; charts are SVG, dynamic paint uses CSSOM), `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, COOP.
- Input validation on every write (`src/server/lib/validate.mjs`); SQL via prepared statements only; static file paths clamped to `src/web`.
- Login throttling: 6 attempts per 10 minutes per IP+email; every success/failure is audited.

## E-mail delivery

Without configuration the Outbox is the mailbox. To send real mail, copy `.env.example` to `.env` and fill in your provider's SMTP settings, then restart the server:

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=you@gmail.com
SMTP_PASS=<app password>
MAIL_FROM=you@gmail.com
```

`.env` is read at start-up (no packages needed). Letters already queued get a **Send now** button in the Outbox; failed attempts show the SMTP error and can be retried. The transport is a dependency-free SMTP client (EHLO, STARTTLS, AUTH LOGIN, DATA) in `src/server/lib/mailer.mjs`, verified against a local fake SMTP server by `node scripts/smtp-check.mjs`; a run against a real provider with TLS credentials is not part of the automated evidence.

## Deliberately not implemented

GitHub issue linking and task attachments (FR-12, FR-13). See `docs/traceability.json` (`deferred`) — a small set of unimplemented requirements is expected in the Chapter 5.2 evaluation.

## Fonts

`Cormorant Garamond` (display — engraved capitals), `Inter` (UI/body), `JetBrains Mono` (data) — self-hosted woff2, SIL Open Font License 1.1, fetched by `scripts/fetch-fonts.mjs`. The earlier blackletter display face (Pirata One) was removed after review: it looked decorative rather than functional; gothic identity now comes from the rose window, lancet arches, stained glass and gilt/crimson palette.
