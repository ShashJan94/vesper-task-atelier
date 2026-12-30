# REPORT_OUTLINE.md — IU DLBCSPSE01 Project Report (Task 1)

Working outline for the written report. Every section names the artefact that already exists in this repository so the prose can be written against evidence rather than memory. Requirement IDs refer to `docs/traceability.json`.

---

## Chapter 1 — Introduction

### 1.1 Problem Statement (≈ 1 page)
Draft argument: a software developer's day is a stream of concurrent intentions — requirements elicitation, design, implementation, testing — each with its own tools, each interrupted. Company issue trackers record *work items* but not the developer's *own* organisation of attention: which task is actually being worked now, what interrupted it, how much uninterrupted time it received, and whether the estimate survived contact with reality. Switching costs and re-orientation are invisible in the tracker's data. State the gap: **existing tools optimise for reporting upward, not for the developer's own focus economy.** Vesper closes the loop by treating *focus* as a first-class, measurable record.

Anchor claims in the course's related-work discussion (intentions, tool-independent monitoring, workspace reconstruction) and cite Bruegge & Dutoit for the task/artifact distinction.

## Chapter 2 — Requirement Specification & Analysis

### 2.1 Objectives
- O1 Identity: only verified, admin-invited members enter (FR-01..04).
- O2 Work: model and progress work items through an explicit workflow (FR-05, FR-06).
- O3 Unique value: measure focus (Vigil sessions, interruptions, flow efficiency, estimate vs actual) — no mainstream tool in the related-work survey records interruptions per focus run (FR-07).
- O4 Insight: derive flow metrics from the event journal, not from manual entry (FR-08).
- O5 Governance: auditability of security-relevant actions (FR-09, NFR-01/02).
- O6 Engineering: small, dependency-free, reproducible, measured (NFR-03/05/06).

### 2.2 Related Work and Scenarios
Related systems table (December 2026 snapshot; stars from GitHub API on 2026-12-28):

| System | Model | Licence | Strength | What Vesper takes / rejects |
|---|---|---|---|---|
| Plane (`makeplane/plane`, ~64.7k★) | project management, cycles, modules | AGPL-3.0 | modern issue tracker, self-host, 5 layouts | takes: issue-key convention, status board, cycle/throughput analytics; rejects: service sprawl (Postgres, Redis, RabbitMQ, S3) |
| Kaneo (`usekaneo/kaneo`, ~10.2k★) | lean board, GitHub sync | MIT | one folder per domain, small surface | takes: domain-module folder layout, GitHub sync concept (deferred FR-12) |
| Vikunja (`go-vikunja/vikunja`, ~6.5k★) | personal tasks | AGPL-3.0 | single binary, SQLite | takes: single-process + SQLite deployment |
| OpenProject (~16.9k★) | classic PM, Gantt | GPL-3.0 | budgets, Gantt | rejects: heavyweight process for an individual developer |
| Linear (proprietary) | issue tracking, Insights | — | best-in-class flow analytics (cycle/lead/estimate/burn-up) | takes: measurement vocabulary (cycle p50 & p85, lead time, burn-up, cumulative flow); rejects: closed data model — Vesper's Vigil is the differentiator |
| Huly / Focalboard | all-in-one; kanban | EPL-2.0 / — | — | noted as frozen/unmaintained in late 2026 → excluded from consideration |

Best practices adopted for the dashboard (cite Linear Insights docs, Atlassian flow-metrics template, toolstack PM guide):
1. Few dashboards, each with a purpose: one "Watch" screen for a solo developer.
2. Context beats raw numbers: every KPI shows a 28-day delta with direction; every chart carries a one-line "how to read" note.
3. Percentiles over means: cycle time reported as median and p85; the mean alone is misleading.
4. Separate scope from progress: burn-up (scope line vs completion area) instead of burndown.
5. Lead feedback over lagging vanity: WIP aging and WIP-limit signal ("smallest WIP") are surfaced next to throughput.
6. Honest instrumentation: estimate-vs-actual compares *logged Vigil hours* and says so, rather than pretending to measure wall-clock effort.

Scenarios:
- **Problem scenario S1** (write ~200 words): Ilse has three tasks open — a bug from QA, a design spike, a feature PR. She starts the bug, gets pulled to review, returns and cannot remember where she was; her tracker shows three "In Progress" items and no record of the interruption. Her weekly report says nothing about why the spike slipped.
- **Problem scenario S2**: A team lead invites a new developer; there is no way to prove that the person's e-mail is theirs and role rights are ad hoc in a spreadsheet.
- **Visionary scenario V1**: Ilse signs in with credentials she sealed from an invitation; she moves VES-42 to In Progress, lights a 25-minute Vigil, logs one interruption when the review request lands, and ends the Vigil. On Friday the Watch shows her cycle-time p50 down 33% and 6.1 focus hours; she realises P1 tasks are the ones ageing past 11 days.
- **Visionary scenario V2**: The administrator invites `new.dev@…` as Developer; the Outbox holds the single-use letter; 40 minutes later the member appears as verified. A role is changed to Viewer and the next request is refused with 403 — recorded in the Audit.

### 2.3 Functional & Nonfunctional Requirements
Use `docs/traceability.json` as the requirement register. Put the FR table (ID, statement, priority, status) and NFR table (ID, quality attribute, measurable criterion, verification) into the report. Explicitly list FR-11..13 as *specified, deliberately not implemented* (Chapter 5.2 expects some).

### 2.4 System Models (UML — to draw; sources are in the code)
- **Use case diagram** — actors: Administrator, Maintainer, Developer, Viewer. Use cases: Sign in, Accept invitation, Invite member, Change role/suspend (Admin), Create task, Advance task (validated), Light/stop Vigil, Log interruption, View dashboard, Read task journal. Source: `src/server/middleware/rbac.mjs` matrix, `scripts/smoke.mjs` names.
- **Class diagram** — entities: `User`, `Invitation`, `Session`, `Project`, `Task`, `TaskEvent`, `FocusSession`, `AuditEntry`, `OutboxMessage`; relations: User 1—* Task (assignee/reporter), Task 1—* TaskEvent, Task 1—* FocusSession, User 1—* Invitation (invited_by), Project 1—* Task. Source: `src/server/db/migrations/001_init.sql`.
- **State machine** — `Task` lifecycle exactly `TRANSITIONS` in `src/server/modules/tasks/tasks.controller.mjs` (backlog→ready; ready→in_progress|backlog; in_progress→review|blocked|done; review→done|in_progress; blocked→in_progress|ready; done→in_progress [maintainer+]). `FocusSession`: idle → burning → (interrupt*) → burning → ended; `Invitation`: pending → accepted | revoked | expired.
- **Sequence diagrams** — (a) Invitation & first sign-in (admin → POST /api/invitations → Outbox → invitee lookup → accept-invite → session); (b) Advance task with guard (developer → transition → RBAC/ownership check → transition validation → event insert → audit); (c) Vigil start/interrupt/stop; (d) Dashboard request (controller → metrics service → rows from tasks/events/focus_sessions → computed series).
- **Activity diagram** — metrics computation (load tasks → load events → build status timeline → weekly buckets → CFD → KPI periods → response).

### 2.5 User Interfaces
Screens from `docs/metrics/screenshots/` (12 PNGs). Reference `docs/DESIGN.md` for the design system; include the sign-in hero, the Watch dashboard, the Board, a task detail and the Members screen as figures. Note the "Gothic Iconic" direction as a deliberate response to the brief; evaluate its usability trade-off in 5.2.

## Chapter 3 — System Design

### 3.1 Design Goals & Enabling Technology
Goals: security-first identity (verified membership), small attack surface, single-runtime deployability, legibility on long sessions, measurable performance. Enabling technology: Node 24 `node:http` + built-in `node:sqlite` (WAL), vanilla ES-module SPA, hand-authored SVG charts, self-hosted OFL fonts, scrypt, Node `crypto`. Justify against alternatives with `docs/PLAN.md` §2 (route table).

### 3.2 Subsystem Decomposition (package/component diagram)
Five subsystems, mapped to `src/server/modules` and `src/web`:
1. **Identity & Access** — auth, users, invitations, sessions, RBAC policy (`middleware/rbac.mjs`), CSRF gate (`server.mjs`), rate limiter (`auth.controller.mjs`).
2. **Work Management** — projects, tasks, workflow graph, event journal (`task_events`).
3. **Focus Telemetry (Vigil)** — focus sessions, interruptions.
4. **Analytics** — `metrics.service.mjs` (pure derivation from rows), charts (`charts.js`).
5. **Governance** — outbox, audit log.
Plus the **Presentation shell** (`app.js`, views) and **Client data layer** (`api.js`, `store.js`).

### 3.3 Hardware/Software Mapping (deployment diagram)
One node: browser (Chromium/Firefox/Safari) ⇄ HTTP loopback `127.0.0.1:4173` → Node server → SQLite file `data/vesper.db` (+ WAL). Static assets from `src/web`; fonts from `src/web/fonts`. No external services at runtime (deployment note: `COOKIE_SECURE=1` + TLS reverse proxy required for non-loopback exposure).

### 3.4 Access Control and Security
Describe: invite-only verification (possession of link = mailbox proof), scrypt, hashed session tokens, cookie flags, CSRF header, CSP and headers, RBAC matrix table (copy from `rbac.mjs`), ownership restriction for developers, last-admin invariant, audit. Threat notes: replay of invite token (single-use + 72 h + revoke + new link invalidates old hash), session fixation (token regenerated each login, stored hashed), enumeration (lookup returns generic 404; login errors do not distinguish user vs password), XSS (escaped output helpers; CSP without inline), SQL injection (prepared statements).

### 3.5 Persistent Data Management
Schema from `001_init.sql`: 9 tables, FK + CHECK constraints, indexes; migrations tracked in `schema_migrations`; event sourcing for workflow so all flow metrics derive from `task_events`; WAL + `busy_timeout`; backup = copy one file. Note deliberate omission of soft-delete except `archived_at` column reserved.

### 3.6 Global Software Control
Synchronous request/response; the workflow graph acts as the global control policy; ID generation per project (`number` = max+1 inside a transaction); optimistic concurrency not yet enforced (documented limitation); in-memory rate-limit map is per-process.

## Chapter 4 — Object Design

### 4.1 Identity & Access package
Classes and responsibilities; `User` attributes; `Invitation` tokens hashed; `Session`; `rbac.MATRIX` capability sets; `requireUser(req, capCheck)`; `assertTaskWrite`. Key methods: `hashPassword/verifyPassword`, `createSession/destroySession/currentUser`, `check(body, spec)`.
### 4.2 Work Management package
`tasks.controller` handlers, `TRANSITIONS`, `taskDetail()` projection (task + events + focus sessions + aggregates), `SELECT_TASK` derived columns (`focus_minutes`, `active_focus`, `interruptions`), `project` serialization with counts.
### 4.3 Focus Telemetry package
`focus.controller` start/stop/interrupt constraints; `FocusSession` invariants (one active per user; only on in_progress; only owner may mutate).
### 4.4 Analytics package
`metrics.service.overview()` pipeline and definitions (`meta.definitions`), formulas: cycle p50/p85, lead, throughput delta, flow efficiency (Vigil minutes ÷ 8h × cycle days, cap 100), CFD status-at-time, estimate accuracy.
### 4.5 Governance package
`audit.log/list`, outbox, and the client chart primitives if treated as a package (`charts.js`).

(Draw one UML class diagram per package header; class diagrams may reference classes from other packages "for readability" as the template allows.)

## Chapter 5 — Conclusion and Evaluation

### 5.1 Prototypical Implementation
- Typography change log for the evaluation: blackletter display face (Pirata One) replaced by Cormorant Garamond 700 capitals after usability review — gothic identity kept through geometry, glass and colour; note the trade-off in 5.2.
- Run instructions: `node scripts/seed.mjs` → `node src/server/server.mjs` → `http://127.0.0.1:4173`; seeded admin `admin@vesper.dev / vesper-gothic-2026`.
- Screens: figures from `docs/metrics/screenshots/`.
- **Table 5.1 complexity (from `docs/metrics/METRICS.md` §1)**: SLOC table by area (Server, Web JS, Web HTML/CSS, Tooling) with files/lines/code/comment/blank — insert the recorded numbers, do not retype by hand.
- Structure metrics (from `docs/metrics/METRICS.md` §2): 29 HTTP endpoints across 9 domain modules, 9 SQL tables, 11 UI view modules, 7 SVG chart renderers, 42 design tokens, 371 CSS rules, 274 JS functions, 133 exports. Total 4,747 physical SLOC (4,155 code) in 50 files.

### 5.2 Evaluation of Goals / Methods and achievement of objectives
- **Requirements verification table**: one row per FR/NFR from `traceability.json`: implemented / partial / deferred, evidence (endpoint + test name, file), note. Passing acceptance suite: 42/42 (`docs/metrics/smoke.json`); coverage % from metrics.
- **NFR evaluation**: security (list controls + honest gaps: no MFA, no audit tamper-evidence, no HTTPS termination built in, rate limiter per-process), privacy (email visibility scoping), performance (measured p50/p95 table vs NFR-03 target 300 ms), usability (gothic direction trade-off: display typography restricted to titles; body text neutral; contrast and focus states; not screen-reader audited → partial), supportability (scripts, traceability, zero dependencies), portability (Node only).
- **Unimplemented requirements**: FR-12 (GitHub linking) and FR-13 (attachments) and why; FR-11 (SMTP) is implemented via a dependency-free client verified against a local fake SMTP server (`scripts/smtp-check.mjs`), with a note that a real provider run is not part of the automated evidence.
- **Threats to validity**: fixture is synthetic and deterministic; flow-efficiency definition assumes an 8 h workday and only counts Vigil-logged time (under-count by design — the estimate-accuracy metric is therefore a *lower bound* on effort); single-node SQLite; no multi-tenant isolation.

### 5.3 Conclusion
What the project demonstrates: a full software-engineering pass from problem statement through requirements, architecture and object design to a measured prototype; the Vigil concept as a defensible original contribution; what I would do differently (e.g., add optimistic locking, Alembic-style migration tooling, screen-reader audit, a second metrics window for weekly sampling noise). Critical notes: scope kept small at the cost of integrations; hand-rolled auth increases review burden but kept the system completely dependency-free.

---

## Appendix / attachments
- A: full API table (README §API) and smoke-test log.
- B: UML diagrams (PlantUML/PNG) to be authored from §2.4 and §4.
- C: metrics.json and screenshots.

## Checklist before submission
- [x] Traceability file complete and metrics generated from it
- [x] Acceptance suite green (42/42), UI click-through green (12/12 steps, `scripts/uitest.mjs`), SMTP check green (3/3), screenshots captured at 3 widths
- [ ] Write prose per section above (target ≈ 25–30 pages excluding attachments)
- [ ] Draw 6+ UML diagrams (use case, class, state ×2, sequence ×2, deployment, package)
- [ ] Insert SLOC table and screenshots from `docs/metrics/`
- [ ] Verify every number in the text against `docs/metrics/METRICS.md`
- [ ] Upload final PDF to IU campus portal (per IU cover sheet & declaration of authorship)
