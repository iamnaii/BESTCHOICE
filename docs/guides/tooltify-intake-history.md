# Tooltify historical receipt reporting

This importer writes only `ImportedStockReceiptBatch`, `ImportedStockReceipt`, and `ImportedStockReceiptLink`. It must not receive physical stock, change a Product or its prices/date, create a payable, or rewrite a sale/payment/contract/journal.

## Operator sequence

1. Freeze complete receipt exports and a manifest in a private operator directory. Each file declares SHA-256 and an inclusive Bangkok date range. Explicit per-row classification overrides bind row number, expected name, kind and reason. One detail row is one unit, including identical accessory rows.
2. Link existing verified Tooltify opening-stock products to source events. Every link needs the original stock date, a verified CREATE receipt item, and an evidence reason. A repeated IMEI must link to its actual receipt cycle. Known archived snapshot copies can be suppressed by exact product ID, original receipt date and deletion timestamp, with an explicit historical-source statement. Never infer provenance from a name prefix alone.
3. Back up production and restore it into an isolated database. Apply the additive schema migration there, dry-run, inject a failure, apply, replay, and compare hashes of protected tables. File totals include non-stock rows; graph counts exclude them.
4. Dry-run the reviewed manifest against the intended database:

```sh
./node_modules/.bin/tsx --tsconfig apps/api/tsconfig.json apps/api/src/cli/tooltify-intake.cli.ts --manifest /private/manifest.json --out /private/plan.json
```

5. After review and required production authorization, use the exact plan hash and database fingerprint from that dry-run. `--apply` also requires `CONFIRM_TOOLTIFY_INTAKE=YES_I_AM_SURE`. Keep database credentials in environment/established private connection configuration; never put them in command arguments or reports.
6. Run a fresh dry-run and replay: `create` must be zero. Verify current stock, prices, source sales and financial records are unchanged, and verify dashboard figures against source month/category counts.

Overlapping changed exports fail closed. A new corrected historical report is not permission to silently replace an applied batch. Replays validate source hashes, events, source references, link evidence and archived-suppression proof. A later real native receipt with a changed stock date remains visible.

## Interpretation

Receipt and sale counts need not match per month. The chart reports events; a complete inventory reconciliation additionally needs opening balances, returns, transfers and adjustments/writeoffs. Preserve discrepancies for evidence review instead of fabricating balancing movements.

The SHOP imported-history permission controls historical receipt visibility. A reader without it retains the existing native-stock view. Explicit source discount items are excluded from physical sales counts and top sellers while their monetary contribution remains in all-scope revenue.
