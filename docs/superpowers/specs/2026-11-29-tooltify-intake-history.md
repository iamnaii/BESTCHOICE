# Tooltify intake history

Owner approved adding historical receipt events to stock movement analytics. Current chart compares full imported sales with product records created from opening stock; the receipt population is incomplete even after fixing its date grouping.

Import the archived six two-month intake exports from October 2025 through September 2026 and a fresh October–November 2026 export. Reconcile each file's count and cost before interpretation. One detail row is one source unit; preserve repeated barcodes and identical rows using occurrence counts. No supplier/operator personal details need to enter analytics storage. Non-stock discount rows remain auditable but never count as physical intake.

Keep receipt history separate from Product, sale/payment/contract, purchase order, goods receiving, supplier payable and journal tables. Link opening-stock product records to historical receipt events so the chart counts the event only once. Record both the source receipt date and the existing product receipt date in the link; do not change product dates or prices. Explicit source evidence is required for ambiguous matching; labels alone cannot establish import provenance.

Reads obey existing SHOP imported-history permission and branch/category scope. Without that permission do not expose or query imported historical counts. Native receipt counts retain their existing semantics and null-date fallback. Future dates do not count yet. Return coverage information and disclose that intake/sales alone are not a complete transfer/return/writeoff reconciliation.

An operator CLI defaults to dry-run, validates file hashes and totals, binds writes to a reviewed plan hash and database identity, performs all history writes in one transaction, and fails on conflicting existing events/links. Repeated import must add zero rows and preserve counts. Production application requires backup, restored rehearsal, rollback/failure injection and before/after protection proofs. No invented receipt, opening balance, return or adjustment may force a reconciliation to zero.

Acceptance: full source intake counts (less explicit non-stock exclusions) appear in the correct Bangkok months, opening-stock copies are not counted twice, unchanged current stock/cost/prices/sales/financial records are proved, unknown categories and any reconciliation gap are reported honestly.


Archived opening-stock projections: the reviewed operator manifest may list exact already-deleted Product IDs with their original receipt and deletion timestamps, supported by owner confirmation that historical operations remained Tooltify. Suppress only unchanged archived copies when the authorized batch is included. This is snapshot replacement evidence, not an assertion that each archived row matches a particular receipt event; restoration or a new receipt date restores native counting. Persist and verify this evidence on every replay.

Physical sales classification excludes the exact source discount item from unit counts/top sellers, while preserving its monetary contribution to all-scope revenue. Three explicitly identified phone names with missing categories are devices. No ImportedSale financial fields are modified.
