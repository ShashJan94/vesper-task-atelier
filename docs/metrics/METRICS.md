# Vesper — recorded metrics
Generated 2026-12-30T23:52:22.950Z · Node v24.19.0 · zero external dependencies

> Reproduce: `node scripts/seed.mjs`, `node scripts/smoke.mjs`, `node scripts/visual.mjs`, `node scripts/metrics.mjs`.

## 1. Size (SLOC — physical lines)

| Area | Files | Lines | Code | Comment | Blank |
|---|---:|---:|---:|---:|---:|
| Server (API, DB, middleware) | 23 | 1517 | 1342 | 33 | 142 |
| Web client (JS modules) | 18 | 1795 | 1593 | 27 | 175 |
| Web client (HTML + CSS) | 6 | 650 | 560 | 31 | 59 |
| Tooling & tests (seed, smoke, metrics, QA) | 8 | 1433 | 1247 | 42 | 144 |
| **Total** | **55** | **5395** | **4742** | **133** | **520** |

## 2. Structure

- HTTP endpoints: **30** across 9 domain modules
- SQL tables: **9** (2 migration file)
- UI views: **11** · SVG chart renderers: **7**
- Design tokens: **42** CSS custom properties · CSS rules: **371**
- JavaScript functions/arrows: **331** · exports: **143**

## 3. Requirements coverage (docs/traceability.json)

| Measure | Value |
|---|---:|
| Functional requirements implemented / total | 11 / 13 |
| Functional requirements deferred | 2 |
| Must/should requirements implemented | 10 / 10 (100%) |
| NFRs implemented · partial | 5 · 1 |
| Requirements with at least one passing acceptance test | 11 |
| Requirements with declared tests passing | 42 / 42 |
| Requirements with missing evidence (file/endpoint) | 0 |

| ID | Requirement | Status | Endpoints | Tests passing / declared |
|---|---|---|---:|---:|
| FR-01 | Verified sign-in, throttled failures, audited attempts | implemented | 3 | 5 / 5 |
| FR-02 | Admin adds member by email + role; single-use, expiring, revocable invitation; outbox copy | implemented | 5 | 6 / 6 |
| FR-03 | Invitee verifies email by accepting link and sets password; account becomes active + verified | implemented | 2 | 3 / 3 |
| FR-04 | Four-role RBAC on every endpoint; role change; suspend/reactivate; last-admin protection | implemented | 3 | 7 / 7 |
| FR-05 | Projects and tasks with type, priority, estimate, assignee, due date | implemented | 5 | 3 / 3 |
| FR-06 | Validated, journaled workflow transitions (backlog→ready→in_progress→review→done, blocked detour, guarded reopen) | implemented | 2 | 5 / 5 |
| FR-07 | Vigil focus sessions: start on in_progress task, interruption counter, stop, history; flow efficiency derived | implemented | 5 | 6 / 6 |
| FR-08 | Dashboard: KPI tiles with period deltas, burn-up, throughput comparison, cycle/lead by member, CDF, WIP aging, estimate vs actual, priority mix | implemented | 1 | 2 / 2 |
| FR-09 | Admin views outbox and audit log | implemented | 2 | 2 / 2 |
| FR-10 | Task detail with full event timeline, focus history and property editing | implemented | 2 | 1 / 1 |
| FR-11 | Invitation e-mail delivery over SMTP (with outbox fallback, retry and mail-draft) | implemented | 2 | 2 / 2 |
| FR-12 | GitHub issue / PR linking | deferred | 0 | 0 / 0 |
| FR-13 | File attachments on tasks | deferred | 0 | 0 / 0 |
| NFR-01 | Security | implemented | 0 | 0 / 0 |
| NFR-02 | Privacy | implemented | 0 | 0 / 0 |
| NFR-03 | Performance | implemented | 0 | 0 / 0 |
| NFR-04 | Usability & accessibility | partial | 0 | 0 / 0 |
| NFR-05 | Supportability | implemented | 0 | 0 / 0 |
| NFR-06 | Portability & deployment | implemented | 0 | 0 / 0 |

## 4. Test suites

| Suite | Script | Passed / total | Ran at |
|---|---|---:|---|
| API acceptance | `scripts/smoke.mjs` | 42 / 42 | 2026-12-30T23:51:52.155Z |
| SMTP delivery (fake local server) | `scripts/smtp-check.mjs` | 3 / 3 | 2026-12-30T23:50:43.702Z |
| UI click-through (real clicks) | `scripts/uitest.mjs` | 12 / 12 | 2026-12-30T23:50:31.990Z |

Per-test detail: `smoke.json`, `smtp-check.json`, `uitest.json`.

## 5. Performance (isolated instance, 15 runs per route)

| Route | p50 (ms) | p95 (ms) | min | max | Response bytes |
|---|---:|---:|---:|---:|---:|
| GET /api/health | 15.7 | 16.5 | 1.2 | 16.5 | 74 |
| GET / (index.html) | 15.5 | 17.1 | 1 | 17.1 | 909 |
| GET /api/auth/me | 14.6 | 16.7 | 0.8 | 16.7 | 355 |
| GET /api/tasks (list) | 15.7 | 22.3 | 2.7 | 22.3 | 76924 |
| GET /api/metrics/overview?weeks=8 | 16.1 | 42.1 | 5.1 | 42.1 | 15403 |
| GET /api/tasks/:id (detail) | 16.2 | 28.2 | 9.6 | 28.2 | 1617 |
| GET /api/users (admin) | 15.8 | 18.6 | 2.5 | 18.6 | 1637 |

Measured on Node v24.19.0, loopback, seeded fixture of 104 tasks / 6 members. NFR-03 target: dashboard p95 < 300 ms → met.

## 6. UI evidence

12 screenshots in `docs/metrics/screenshots/`: `01-login.png`, `02-dashboard.png`, `03-board.png`, `04-tasks.png`, `05-task.png`, `06-vigil.png`, `07-members.png`, `08-outbox.png`, `09-audit.png`, `10-mobile-dashboard.png`, `11-mobile-board.png`, `12-tablet-dashboard.png`
