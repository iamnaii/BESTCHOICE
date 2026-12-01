# Owner overview implementation plan

> Execute with Superpowers subagent-driven-development. See [approved design](../specs/2026-12-01-owner-home-shop-finance-design.md).

Goal: deliver a read-only OWNER workspace with company-scoped cash, intake, queues, trading and finance information. NestJS services prepare the sections, React renders links and filters, PostgreSQL and a synthetic local preview verify the same reads. Use Bangkok dates and the authenticated scope before aggregation.

## Review focus

Verify partial receipts across midnight, unauthorized users and single-company owners, incomplete origins, same-day transfers, and unavailable accounting evidence.

- [x] Financial sections. Implement OwnerMoneyService in apps/api/src/modules/owner-home/owner-money.service.ts. Verify receipt cash from effective installment receipts, aging, posted company-specific accounts, and gross/net income reconciliation with tests including missing evidence.
- [x] Intake. Implement OwnerIntakeService in apps/api/src/modules/owner-home/owner-intake.service.ts, with separate incoming units and confirmed internal transfers, immutable receipt branch/time, active source links and filters. Check a transfer of a newly acquired device and incomplete trade-in classification.
- [x] Client. Build apps/web/src/pages/OwnerHomePage including section retry, role-aware navigation and links, five recent intake rows, full daily list and mobile layout. Test role routing and scope changes.
- [x] Integration. Register OwnerHomeController and owner-only policy, shop operational data, tasks and branch comparisons, shared wire contract, read-only scoped preview routes. Verify direct API denial and company partition, isolated database, local:check and browser.
