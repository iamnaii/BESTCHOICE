# Tooltify Intake History Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. Owner already authorized execution; proceed inline with a final independent review.

**Goal:** Fill historical intake analytics without changing physical stock or financial balances.

**Architecture:** Dedicated receipt batches/events and product-event links retain immutable source evidence. A guarded CLI imports validated XLSX events; the stock dashboard combines authorized history with native receipts while suppressing linked opening-stock copies.

**Tech Stack:** NestJS, Prisma/PostgreSQL, ExcelJS, Vitest, React.

**Spec:** `docs/superpowers/specs/2026-11-29-tooltify-intake-history.md`

## Global Constraints
- No mutations to physical stock, prices, sales, contracts, payments, payables or journals.
- Bangkok event dates; no fabricated physical-receipt dates.
- IMEI is not a unique event identity; source occurrence is required.
- Respect SHOP history permission, active branch/company and inventory scope.
- Reconcile raw source row count/cost including explicit non-stock rows before filtering.
- Production needs backup, rehearsal, reviewed plan and unchanged-data proof.

## Review Focus
- Same IMEI received multiple times and identical accessory rows retain multiplicity.
- Overlapping exports and modified historical rows must not silently duplicate events.
- Linked opening stock suppresses only the recorded receipt, not later native re-entry.
- Unprivileged/FINANCE/foreign-branch reads never expose imported receipts.
- Discount/unknown rows and missing movement types never masquerade as a balanced inventory ledger.

### Task 1: Source validation and event storage
**Files:** `apps/api/prisma/schema.prisma`, additive migration, `apps/api/src/cli/tooltify-intake/{source,importer}.ts`, tests alongside.
**Interfaces:** `loadIntakeSources(manifest): Promise<IntakeInput>`; `planIntake(tx,input): Promise<IntakePlan>`; `applyIntake(tx,input,expectedPlanHash): Promise<IntakeResult>`.
- [x] Add failing tests for source totals, explicit categories, multiplicity, overlap conflicts, replay and transaction rollback.
- [x] Implement dedicated batch/event/link models and parser using existing XLSX/date utilities.
- [x] Implement read-only planning and atomic, replay-safe history-only writer.
- [x] Verify isolated PostgreSQL tests and protected-table hashes.

### Task 2: Authorized analytics and operator entry point
**Files:** `apps/api/src/cli/import-tooltify-intake.cli.ts`, `apps/api/src/modules/products/services/stock-intake-analytics.service.ts`, `stock-overview.service.ts`, `apps/web/src/pages/StockPage/{types.ts,components/StockDashboardTab.tsx}`, tests and preview fixtures.
**Interfaces:** `StockIntakeAnalyticsService.read(branchId,scope,asOf,actor)` returns monthly native/imported counts and coverage metadata. Reuse existing sales month window and imported-history authorization.
- [x] Add failing integration tests for history + native union, linked copies, later re-entry, scope/security, future/Bangkok boundaries and non-stock rows.
- [x] Wire dashboard and clear source/coverage copy; add guarded dry-run/apply CLI.
- [x] Run targeted tests, whole-branch read-only review, `npm run local:check`, and same-checkout stock browser checks.

### Task 3: Production preparation and application
**Files:** ignored `.tmp/intake-history/`, delivery report under `Tooltify-Migration/intake-history-20261129/`.
- [x] Freeze seven validated source exports and explicitly resolve source/product links using migration receipts and owner decisions.
- [x] Compare source intake, historical sales and stock; document unmatched movements without fabricating entries.
- [x] Backup production; rehearse migration/import, failure rollback and replay on restored data.
- [ ] Commit/push/merge/deploy within the owner's existing authorization; apply reviewed import transaction after schema is available.
- [ ] Verify counts, date/category grouping, repeated import zero changes, protected data unchanged and production UI.
- [ ] Record proof paths, final counts, remaining source-history limitations and preview URL.
