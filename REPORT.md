# Vesper — Project Report

**Course:** IU DLBCSPSE01 — Project: Software Engineering · **Task 1:** A unique task management system for software developers
**Deliverable:** working prototype + specification + measured evidence
**Repository contents:** zero-dependency Node web application (server + SPA), plan, design system, traceability, QA scripts, screenshots and metrics

---

## 1. Executive summary

Vesper is a task-management portal built for one user group: **software developers working under interruption**. It keeps the proven skeleton of an issue tracker (roles, projects, tasks, a guarded status workflow, dashboards) and adds the feature no mainstream tool in the survey records: **Vigil** — timed focus runs on a task with an interruption counter, from which flow efficiency and estimate-vs-actual accuracy are derived.

The prototype is complete and runs with no external dependencies: Node ≥ 22.5 (`node:http`, built-in `node:sqlite`) serves a vanilla ES-module single-page app with a custom "Gothic Iconic" design system (self-hosted OFL fonts, hand-drawn SVG charts).

| Area | Status |
|---|---|
| Authentication & invitation-based onboarding | Done — admin-issued single-use 72 h links, scrypt passwords, session cookies, e-mail delivery over SMTP with Outbox fallback |
| Four-role RBAC | Done — admin / maintainer / developer / viewer, enforced per endpoint, last-admin protection |
| Tasks & guarded workflow | Done — backlog → ready → in progress → review → done, blocked detour, guarded reopen, full event journal |
| Vigil focus telemetry | Done — start/interrupt/stop, planned vs actual, flow efficiency |
| Dashboards with comparisons | Done — KPI tiles with 28-day deltas, burn-up, cumulative flow, created-vs-completed, cycle/lead per member, estimate-vs-actual, WIP aging, priority mix |
| Governance | Done — Outbox, Audit log, Members & roles |
| Requirements traceability | 11/13 functional (2 deferred), 5/6 NFRs implemented, 1 partial |
| Automated verification | API 42/42 · UI click-through 12/12 · SMTP 3/3 (re-run 2026-12-31) |

---

## 2. Requirements coverage

Requirement IDs refer to [`docs/traceability.json`](docs/traceability.json); the roll-up below is reproduced from [`docs/metrics/METRICS.md`](docs/metrics/METRICS.md).

| ID | Requirement | Status |
|---|---|---|
| FR-01 | Verified sign-in; throttled failures; audited attempts | implemented |
| FR-02 | Admin adds member by email + role; single-use, expiring, revocable invitation; outbox copy | implemented |
| FR-03 | Invitee proves mailbox by accepting link and sets password | implemented |
| FR-04 | Four-role RBAC on every endpoint; role change; suspend/reactivate; last-admin protection | implemented |
| FR-05 | Projects and tasks with type, priority, estimate, assignee, due date | implemented |
| FR-06 | Validated, journaled workflow transitions | implemented |
| FR-07 | Vigil focus sessions with interruption counter and derived flow efficiency | implemented |
| FR-08 | Dashboard: KPI deltas, burn-up, throughput comparison, cycle/lead, WIP aging, estimate vs actual | implemented |
| FR-09 | Admin views outbox and audit log | implemented |
| FR-10 | Task detail with event timeline, focus history, property editing | implemented |
| FR-11 | Invitation e-mail delivery over SMTP with outbox fallback, retry, mail draft | implemented |
| FR-12 | GitHub issue / PR linking | deferred |
| FR-13 | File attachments on tasks | deferred |
| NFR-01/02/03/05/06 | Security, privacy, performance, supportability, portability | implemented |
| NFR-04 | Usability & accessibility | partial (responsive layouts + keyboard focus; no formal WCAG audit) |

Deferring FR-12 and FR-13 is deliberate; the evaluation chapter discusses them as future work.

---

## 3. Architecture

```
src/server/      Node HTTP server, config, db (SQLite + SQL migrations), middleware (auth, rbac),
                 lib (crypto, env, errors, http, ids, mailer, validate),
                 modules (auth, users, invitations, projects, tasks, focus, metrics, outbox, audit)
src/web/         index.html, app.js router/shell, api.js, store.js, ui.js, charts.js (SVG), icons.js,
                 format.js, views/ (11 screens), styles/ (tokens, base, components, views), fonts/, assets/
scripts/         seed, smoke, uitest, smtp-check, visual (+ cdp helper), metrics, fetch-fonts
docs/            PLAN.md, DESIGN.md, REPORT_OUTLINE.md, traceability.json, metrics/
data/            vesper.db (SQLite, WAL; git-ignored)
```

- **Runtime:** Node ≥ 22.5 only. No `npm install`, no framework, no build step. Supply-chain surface is zero.
- **Persistence:** SQLite file via built-in `node:sqlite`; 9 tables created by two SQL migrations run at boot.
- **Event-sourced workflow:** every status transition, property edit, Vigil run and security-relevant action is written to `task_events` / `focus_sessions` / `audit_log`; all dashboard metrics are computed on read from those timestamps, so numbers cannot drift from the data.
- **API:** 30 JSON endpoints across 9 domain modules under `/api`; mutating calls require the `X-Requested-With: vesper` CSRF header and a session cookie.
- **UI:** vanilla ES-module SPA with hash routing; charts are generated as SVG in `charts.js`; dynamic colours use CSSOM to satisfy a strict `default-src 'self'` CSP with no inline script or style.

Design rationale and rejected alternatives (Next.js/Prisma, FastAPI, forking existing OSS, OAuth) are recorded in [`docs/PLAN.md`](docs/PLAN.md).

---

## 4. Security design

- Passwords hashed with `scrypt` (N=16384, per-user 16-byte salt), constant-time compare; policy ≥ 10 chars with letter and digit.
- Sessions: 256-bit random token in `HttpOnly; SameSite=Lax` cookie, only its SHA-256 stored, 12-hour expiry, server-side revocation, revoked on suspension.
- CSRF: SameSite=Lax plus mandatory `X-Requested-With: vesper` header on every mutating request; no CORS headers sent.
- Headers: strict CSP `default-src 'self'`, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, COOP.
- Input validation on every write; prepared statements only; static file paths clamped to `src/web`.
- Login throttling (6 attempts / 10 min per IP+email); every success and failure audited.
- Invitations: single-use token, 72-hour expiry, revocable and resendable (resend revokes the old link); possession of the link is the e-mail verification.
- Authorization: single capability table in `src/server/middleware/rbac.mjs`; developers can only mutate tasks they reported or are assigned; the last active admin cannot be demoted or suspended.

---

## 5. Verification evidence

All evidence is reproducible from the repository. Recorded outputs live in `docs/metrics/`.

| Suite | Script | Result | Artefact |
|---|---|---|---|
| API acceptance (auth, invitations, RBAC, workflow, Vigil, metrics, audit) | `node scripts/smoke.mjs` | 42 / 42 passed (re-run 2026-12-31) | `docs/metrics/smoke.json` |
| UI click-through in headless Chrome/Edge (12 real clicks) | `node scripts/uitest.mjs` | 12 / 12 passed | `docs/metrics/uitest.json` |
| SMTP delivery against local fake server (send, record failure, retry) | `node scripts/smtp-check.mjs` | 3 / 3 passed | `docs/metrics/smtp-check.json` |
| Screenshots at 1440 / 768 / 390 px (12 screens) | `node scripts/visual.mjs` | captured | `docs/metrics/screenshots/` |
| Size, structure, coverage, latency | `node scripts/metrics.mjs` | 5,395 SLOC across 55 files; 30 endpoints; 9 tables | `docs/metrics/METRICS.md` |

Performance (isolated instance, 15 runs/route): dashboard p95 42.1 ms, task list p95 22.3 ms, all routes p50 ≈ 15 ms on loopback — NFR-03 target (< 300 ms p95) met.

---

## 6. How to run and verify

```bash
node scripts/seed.mjs                     # first run only: creates data/vesper.db with 10 weeks of fixture work
node src/server/server.mjs                # http://127.0.0.1:4173
```

Sign in as `admin@vesper.dev` / `vesper-gothic-2026`. Full walkthrough — invitation flow, roles, workflow, Vigil, dashboards, SMTP setup, reset, troubleshooting — is in [README.md](README.md) → *Detailed user guide*.

To re-verify after a server is running: `node scripts/smoke.mjs` (against a throwaway DB if you want to preserve your data — see README). `node scripts/seed.mjs --reset` wipes rows and restores the demo fixture.

---

## 7. Known limitations and deferred work

- **FR-12 GitHub issue/PR linking** and **FR-13 task attachments** are deferred; they are tracked in `docs/traceability.json`.
- **SMTP delivery to a real provider** with TLS credentials is implemented but not part of automated evidence; delivery, failure recording and retry are proven against a local fake SMTP server (`scripts/smtp-check.mjs`).
- **NFR-04 accessibility** is partial: responsive layouts, semantic landmarks and visible focus states exist, but no formal WCAG 2.2 audit has been run.
- **Scale:** metrics are computed on read from events; fine to tens of thousands of tasks, after which rollup tables would be needed (documented in `docs/PLAN.md` §2.4).
- **Single-process demo scope:** no clustering, rate-limit store is in-memory, database is a local SQLite file.

---

## 8. Repository map

| Path | What it is |
|---|---|
| [`README.md`](README.md) | Overview, quick start, detailed user guide, scripts, API reference, security notes, e-mail setup |
| [`docs/PLAN.md`](docs/PLAN.md) | Problem framing, options weighed, architecture/object design, decision record |
| [`docs/DESIGN.md`](docs/DESIGN.md) | "Gothic Iconic" design system contract (tokens, typography, components) |
| [`docs/REPORT_OUTLINE.md`](docs/REPORT_OUTLINE.md) | IU chapter outline mapped to repository evidence |
| [`docs/traceability.json`](docs/traceability.json) | Requirement → endpoints → tests mapping |
| [`docs/metrics/METRICS.md`](docs/metrics/METRICS.md) | Recorded measurements, coverage roll-up, latency, test results |
| `docs/metrics/screenshots/` | 12 UI screenshots (desktop, tablet, mobile) |
| `scripts/` | Seed, smoke, UI test, SMTP check, screenshot, metrics, font fetch |
| `src/` | Server modules and SPA client |
| `data/` | Runtime SQLite database (git-ignored) |
