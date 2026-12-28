# Vesper — task atelier for developers

Prototype for IU **DLBCSPSE01 — Project: Software Engineering, Task 1**: a unique task-management system for software developers.
Zero external dependencies: Node ≥ 22.5 (`node:http`, built-in `node:sqlite`) + a vanilla ES-module SPA with a custom "Gothic Iconic" design system.

- Plan and trade-offs: [`docs/PLAN.md`](docs/PLAN.md)
- Design system contract: [`docs/DESIGN.md`](docs/DESIGN.md)
- Report outline (IU chapters mapped to evidence): [`docs/REPORT_OUTLINE.md`](docs/REPORT_OUTLINE.md)
- Requirements traceability: [`docs/traceability.json`](docs/traceability.json)
- Recorded metrics: [`docs/metrics/METRICS.md`](docs/metrics/METRICS.md) · screenshots in `docs/metrics/screenshots/`

## Run it

```bash
node scripts/seed.mjs        # create data/vesper.db with 10 weeks of fixture work (use --reset to rebuild)
node src/server/server.mjs   # http://127.0.0.1:4173
```

Open http://127.0.0.1:4173 and sign in as the seeded administrator:

| Seat | Email | Role |
|---|---|---|
| Ada Vex | `admin@vesper.dev` | admin |
| Mara Crowe | `mara@vesper.dev` | maintainer |
| Ivo Sable / Nadia Rook / Tobias Wren | `ivo@` / `nadia@` / `tobias@vesper.dev` | developer |
| Elena Hart | `elena@vesper.dev` | viewer |

All seeded seats share the password `vesper-gothic-2026` (override with `SEED_ADMIN_PASSWORD`). Environment variables: `PORT`, `HOST`, `VESPER_DB`, `PUBLIC_URL`, `COOKIE_SECURE`. No `npm install` is needed.

## What it does

- **Verified membership only.** No self-registration. An administrator adds a member by email and role; the system issues a single-use, 72-hour, revocable invitation link (also shown in the Outbox because no SMTP is wired in). Accepting the link proves the mailbox, verifies the email, and lets the member set a password (scrypt hash). Sign-in uses an opaque session cookie (HttpOnly, SameSite=Lax, 12 h, server-side revocation) and is rate-limited.
- **Four roles, one policy table** (`src/server/middleware/rbac.mjs`): admin → maintainer → developer → viewer, enforced on every endpoint; developers may only mutate tasks they reported or are assigned; the last active admin cannot be demoted or suspended; suspension revokes sessions.
- **Work items with a guarded workflow**: backlog → ready → in progress → review → done, with a blocked detour and a guarded reopen; every transition is validated, timestamped and journaled in `task_events`.
- **Vigil (the unique feature)**: timed focus runs on a task in progress, with an interruption counter. Flow efficiency and estimate-vs-actual are derived from Vigil telemetry — Vesper's answer to the "intentions" problem in the course literature.
- **Dashboards**: KPI tiles with 28-day deltas, burn-up (scope vs completed), cumulative flow, created-vs-completed comparison, cycle/lead time by member, estimate-vs-actual scatter, WIP aging, Vigil telemetry, priority mix, and an auto-written "What the numbers say" panel.
- **Governance**: outbox, audit log, member administration.

### Screens

`#/login` · `#/invite?token=…` · `#/dashboard` · `#/board` · `#/tasks` · `#/tasks/:id` · `#/vigil` · `#/members` (admin) · `#/outbox` (admin) · `#/audit` (admin)

## Scripts

| Command | Purpose |
|---|---|
| `node scripts/seed.mjs [--reset]` | deterministic fixture: 6 members, 2 projects, 104 tasks, ~480 events, ~530 focus sessions; `--reset` clears rows in place (safe while the server runs) |
| `node scripts/smoke.mjs [url]` | 42 end-to-end acceptance tests (auth, invitations, RBAC, workflow, Vigil, metrics, audit) → `docs/metrics/smoke.json` |
| `node scripts/visual.mjs [url]` | headless Chrome/Edge over CDP: walks every screen and writes 12 screenshots at 1440/768/390 px → `docs/metrics/screenshots/` |
| `node scripts/metrics.mjs` | SLOC, structure, requirement coverage, test roll-up, API latency (isolated QA instance) → `docs/metrics/metrics.json`, `METRICS.md` |
| `node scripts/fetch-fonts.mjs` | re-download self-hosted OFL fonts |

## Layout

```
src/server/   server.mjs · config.mjs · db/ (database.mjs, migrations/001_init.sql) · lib/ · middleware/ · modules/{auth,users,invitations,projects,tasks,focus,metrics,outbox,audit}
src/web/      index.html · app.js (router/shell) · api.js · store.js · ui.js · charts.js (SVG) · icons.js · format.js · views/ · styles/ · fonts/ · assets/
scripts/      seed · smoke · visual (+ cdp.mjs) · metrics · fetch-fonts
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
| Governance | `GET /api/outbox` · `GET /api/audit?limit=` · `GET /api/health` |

## Security notes for the report (Ch. 3.4)

- Passwords: `scrypt` (N=16384) with a per-user 16-byte salt, compared with `timingSafeEqual`; policy ≥ 10 chars with a letter and a digit.
- Sessions: 256-bit random token in an `HttpOnly; SameSite=Lax` cookie; only its SHA-256 is stored; 12 h expiry; revocable; revoked on suspension.
- CSRF: SameSite=Lax + required `X-Requested-With: vesper` header on every mutating call; no CORS headers are ever sent.
- Headers: CSP `default-src 'self'` (no inline script/style; charts are SVG, dynamic paint uses CSSOM), `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, COOP.
- Input validation on every write (`src/server/lib/validate.mjs`); SQL via prepared statements only; static file paths clamped to `src/web`.
- Login throttling: 6 attempts per 10 minutes per IP+email; every success/failure is audited.

## Deliberately not implemented

SMTP delivery (the Outbox renders the exact letter and link), GitHub issue linking, attachments. See `docs/traceability.json` (`deferred`) — a small set of unimplemented requirements is expected in the Chapter 5.2 evaluation.

## Fonts

`Pirata One`, `Cormorant Garamond`, `Inter`, `JetBrains Mono` — self-hosted woff2, SIL Open Font License 1.1, fetched by `scripts/fetch-fonts.mjs`.
