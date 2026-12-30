# Vesper — Project Plan
### IU DLBCSPSE01 Project: Software Engineering — Task 1: A unique task management system for software developers

Status: baseline plan + decision record. Companion docs: `DESIGN.md` (visual system), `REPORT_OUTLINE.md` (IU chapter map), `metrics/METRICS.md` (measured evidence).

---

## 1. Reading of the brief

The examination task asks for a *small but complete* software-engineering artefact: problem statement, objectives, requirements, related work, scenarios, architecture, object design, a prototypical implementation, and a critical evaluation. The prototype must sit on a **unique** feature set ("individual features that suit just you and are not provided by other systems"), not be a generic Kanban clone.

Two deliverables therefore run in parallel:

| Track | Output | IU chapter |
|---|---|---|
| D1 Specification | Problem statement, objectives, FR/NFR, scenarios, models | Ch. 1–2 |
| D2 System | Working portal (auth + RBAC + tasks + dashboards) | 3–4, 5.1 |
| D3 Evidence | Metrics (SLOC, coverage, latency, tests), evaluation | 5.1–5.3 |

The portal the user asked for adds three hard constraints beyond the IU text: (a) login with **valid, verified credentials**, (b) an **admin who adds members by email and assigns roles**, (c) **informative dashboards with comparison graphs**.

---

## 2. Project routes — options weighed

### 2.1 Delivery route (how the prototype is built)

| Route | What it means | Consequences | Verdict |
|---|---|---|---|
| **A. Zero-dependency Node 24** — `node:http` + built-in `node:sqlite` + vanilla ES-module SPA, self-hosted fonts, hand-drawn SVG charts | One runtime, `node src/server/server.mjs` and it runs; no lockfile to break | + zero supply-chain surface, ~0 setup time, every line is defensibly "mine" for the report, runs offline<br>+ trivially measurable SLOC and latency<br>− I hand-roll auth/session/CSRF/validation — must be done carefully and is examinable<br>− no ORM/type safety; mitigated with prepared statements + SQL schema | **Chosen** |
| **B. Next.js 15 / TypeScript monorepo (Plane-style)** — Next.js + Prisma + NextAuth | Mirrors the reference repos most closely | + modern look, hiring-relevant<br>− `npm install` of hundreds of packages, minutes of setup, network failure risk, LLM tokens spent wrestling config, ~400 MB `node_modules`; the auth stack becomes a black box that is harder to *describe* in Ch. 4 object design | Rejected |
| **C. FastAPI + SQLite + React/Vite** | Python API, JS front end | + clean REST, OpenAPI<br>− two toolchains, pip + npm installs on a host whose hermes venv has no pip; more moving parts for no gain | Rejected |
| **D. Self-host or fork an existing OSS tool (Plane / Vikunja / Kaneo)** | Docker compose or fork | + features for free<br>− contradicts Task 1 (must be a system *you* specify with *your own* features); heavy infra; a fork's design cannot honestly be written up as my object design; plagiarism optics | Rejected |

**Decision:** Route A, with folder conventions borrowed from the 2026 reference codebases (see §4) so the structure is recognisably modern without the install weight.

### 2.2 Credential route (how "valid and verified" is enforced)

| Option | Consequences |
|---|---|
| Email+password with self-registration | Anyone can create an account → fails "admin adds members" |
| **Invite-only, admin-issued one-time token → user sets password → email proven by possession of link** | + Admin controls membership and role at issue time<br>+ Possession of the emailed link *is* email verification<br>+ Delivery: a dependency-free SMTP client sends the letter when `SMTP_*` is configured; otherwise the outbox renders the exact message and the UI offers Copy link / mailto draft / Send now<br>− Needs the outbox as fallback when no mail server is configured | **Chosen** |
| OAuth / SSO | Needs IdP secrets, cannot demo offline, opaque in the report |

Password storage: `scrypt` (16-byte random salt, timing-safe compare). Sessions: 256-bit random token in an `HttpOnly; SameSite=Lax` cookie, only its SHA-256 stored server-side, expiry + revocation. Mutating requests require the `X-Requested-With: vesper` header (CSRF), login is rate-limited per IP+email. Every 401/403 is logged to `audit_log`.

### 2.3 Authorisation model

| Option | Consequences |
|---|---|
| Flat user list | Cannot express "admin assigns roles" |
| **Four-role RBAC**: `admin` → `maintainer` → `developer` → `viewer` with an explicit capability matrix in one module | + Small enough to table in the report, big enough to demo 401/403, last-admin protection prevents lockout | **Chosen** |
| Full ABAC/policy engine | Over-engineering for a small system, hard to evaluate |

### 2.4 Data and metrics route

| Option | Consequences |
|---|---|
| **SQLite file via `node:sqlite`; event-sourced status transitions in `task_events`; metrics computed on read from events** | + One file to back up; flow metrics (lead time, cycle time, throughput, CFD) derive honestly from transition timestamps; no drift<br>− Fine to a few 10⁴ tasks, then add rollups | **Chosen** |
| Materialised metric tables | Faster, but stale-by-construction and needs refresh jobs — indefensible for a small system |
| Postgres + Redis (Plane's stack) | Correct at scale; needs Docker, outside the time box |

### 2.5 UI route

| Option | Consequences |
|---|---|
| **Custom "Gothic Iconic" system**: self-hosted Pirata One / Cormorant Garamond / Inter / JetBrains Mono, obsidian + bone + crimson + gilt palette, lancet-arch geometry, stained-glass leads, hand-authored SVG icon set and SVG charts** | + Unmistakably distinct, matches the explicit brief, zero UI-framework weight, fully controllable down to ARIA<br>− More CSS/JS authored by hand, visual QA must be done from screenshots | **Chosen** |
| Tailwind/shadcn default theme | Fast, but reads as generic "AI slop" and ignores the gothic brief |
| Copy Linear's palette | Polished but a template, not a design; weak for the report's "own UI" evaluation |

---

## 3. Requirements captured from the brief (to be carried into Ch. 2 of the report)

Functional (IDs used in `docs/traceability.yaml`):
- FR-01 Admin signs in with a verified account; failed attempts are rate-limited and audited.
- FR-02 Admin adds a member by email + role; the invitation is single-use, expiring, revocable, and the acceptance link is recorded in an outbox.
- FR-03 Invitee verifies by accepting the link and sets a password; account becomes `active` with `email_verified_at`.
- FR-04 Roles enforced on every endpoint; admin can change role / suspend / reactivate; last admin cannot be demoted.
- FR-05 Members create projects and tasks with type, priority, estimate, assignee, due date.
- FR-06 Workflow transitions (`backlog → ready → in_progress → review → done`, plus `blocked`) are validated and journaled.
- FR-07 **Vigil focus sessions** (unique feature): a member starts a timed run on a task; interruptions and context switches are counted; flow efficiency is derived from active time vs cycle time.
- FR-08 Dashboard: KPI tiles with deltas vs previous period, burn-up (scope vs completed), throughput by week, cycle/lead time by assignee, WIP aging, estimate-vs-actual, status distribution.
- FR-09 Admin views outbox and audit log.
- FR-10 Task detail shows full event timeline and focus history.

Non-functional: NFR-01 security (hashed passwords, session revocation, CSP, headers); NFR-02 privacy (viewers never see emails of other members except admin views; audit); NFR-03 performance (dashboard p95 < 300 ms at seed size); NFR-04 usability (keyboard navigation, focus states, reduced-motion, 375/768/1440 layouts); NFR-05 supportability (metrics + traceability scripts, no external services); NFR-06 portability (single `node` command, Node ≥ 22.5).

Deliberately **not** implemented (the IU template says some specified requirements should remain unimplemented): GitHub sync, file attachments, time-zone scheduling, and verified delivery against a real SMTP provider. They are listed in `docs/traceability.json` as `deferred` (plus the real-provider caveat on FR-11).

---

## 4. Folder structure — grounded in December 2026 reference codebases

Pinned refs consulted on 2026-12-28:
- `makeplane/plane` @ `6f1405541d` (64.7k★, AGPL-3.0, preview) — `apps/{admin,api,live,proxy,space,web}` + `packages/{blocks,constants,editor,hooks,i18n,services,types,utils}`; API is Django modules by domain (`serializers/issue.py`, `urls/analytic.py`).
- `usekaneo/kaneo` @ `16b18d3d2c` (10.1k★, MIT) — `apps/{api,docs,mobile,site,web}` + `packages/{permissions,typescript-config,...}`; API is one folder per domain (`task/`, `comment/`, `activity/`, `custom-field/`).
- `go-vikunja/vikunja` @ `cbf190831d` (6.4k★, AGPL-3.0) — Go + Vue, `frontend/src/{components,composables,helpers,constants,assets}`.

Adopted: monorepo-like separation of `src/server` (domain modules, controller/service split, migrations, middleware) and `src/web` (views, charts, styles, fonts), plus `scripts/` for evidence and `docs/` for the report inputs. Not adopted: workspace tooling, Docker, multi-app split — no benefit at this size.

```
taskManagement/
├─ docs/                         # report inputs (not shipped to browser)
│  ├─ PLAN.md  DESIGN.md  REPORT_OUTLINE.md  traceability.yaml
│  └─ metrics/                   # generated: metrics.json, METRICS.md, screenshots/
├─ src/
│  ├─ server/
│  │  ├─ server.mjs              # http bootstrap, static, router mount, security headers
│  │  ├─ config.mjs              # env, paths, port, constants
│  │  ├─ db/ database.mjs        # node:sqlite handle + migration runner
│  │  │   └─ migrations/001_init.sql
│  │  ├─ lib/  http.mjs  validate.mjs  crypto.mjs  errors.mjs
│  │  ├─ middleware/ auth.mjs  rbac.mjs  guard.mjs
│  │  └─ modules/               # one folder per domain (Kaneo convention)
│  │     ├─ auth/ users/ invitations/ projects/ tasks/ focus/ metrics/ audit/
│  ├─ web/
│  │  ├─ index.html
│  │  ├─ app.js  router.js  api.js  icons.js  charts.js  format.js
│  │  ├─ views/  login.js dashboard.js board.js tasks.js task.js vigil.js members.js outbox.js audit.js
│  │  ├─ styles/ tokens.css base.css components.css views.css
│  │  └─ fonts/  *.woff2 fonts.css
├─ scripts/  seed.mjs  metrics.mjs  smoke.mjs  uitest.mjs  smtp-check.mjs  visual.mjs  cdp.mjs  fetch-fonts.mjs
├─ tests/    (driven by scripts/smoke.mjs)
├─ data/     vesper.db (git-ignored)
├─ package.json  README.md  .gitignore  .env.example
```

## 5. Work packages and exit criteria

| WP | Content | Exit criterion |
|---|---|---|
| WP0 | Plan + design tokens | `PLAN.md`, `DESIGN.md` exist |
| WP1 | Schema, db, crypto, auth, RBAC | login/logout/me work; 401/403 paths tested |
| WP2 | Invitations + outbox + member admin | admin invites → accept → login as new member proven by smoke test |
| WP3 | Projects, tasks, transitions, Vigil sessions | event journal + computed metrics non-empty |
| WP4 | Metrics API + dashboards | `/api/metrics/overview` returns all series; UI renders |
| WP5 | Gothic UI (login, dashboard, board, tasks, members, outbox, audit) | screenshots at 1440/768/375 reviewed |
| WP6 | Evidence | `node scripts/metrics.mjs` writes metrics.json + METRICS.md; smoke test green |

## 6. Risk register

| Risk | Likelihood | Mitigation |
|---|---|---|
| Hand-rolled auth flaw | Medium | Single guard path, scrypt, hashed tokens, CSRF header, smoke tests for every negative case |
| Scope creep past course weight | Medium | Deferred list frozen in `traceability.yaml`; no SMTP/Git |
| "Gothic" hurting readability | Medium | Body text stays Inter on 4.5:1+ contrast; gothic reserved for display, chrome, iconography |
| Metrics look fabricated | Medium | Seed is deterministic and labelled; all numbers computed from event rows at request time |
