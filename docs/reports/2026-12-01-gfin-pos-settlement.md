# GFIN POS settlement correction

The POS previously treated the selected merchandise price minus customer cash down as the GFIN transfer. For iPhone 15 Pro 256GB used/THAI at 19,400, this displayed and created a receivable of 19,400 instead of 22,238.75.

POS now requests a scoped `POST /sales/gfin-quote` using `sales.create` and product read authority. Both preview and transactional sale creation use the existing `calcGfinInstallment` through `quoteGfinSale`. The sale writer recomputes from current tables inside the sale transaction and rejects a missing/stale expected transfer or mismatched actual down payment. Unsupported products/rates fail closed. Other providers retain their existing split.

The calculation is saved as `Sale.gfinCalculation`, without backfilling existing sales. The base sale and receipt split remain `Sale.netAmount = downPaymentAmount + financeAmount`. GFIN amounts have separate meanings:

| Component | Example THB |
|---|---:|
| Base merchandise price | 19,400.00 |
| GFIN submit price (23,900 + OVER 2,000) | 25,900.00 |
| Formula down 25% | 6,475.00 |
| Down subsidy | 6,500.00 |
| Actual customer down | 0.00 |
| GFIN principal | 19,425.00 |
| Shop commission 15% | 2,913.75 |
| Gross receivable | 22,338.75 |
| Contract fee deducted | 100.00 |
| Net transfer | 22,238.75 |

Accounting follows the existing external-finance product-revenue account: debit the gross receivable and credit the base sale plus a separately described 2,938.75 merchant-consideration adjustment. The immutable components also appear in JE metadata. S41-1201 remains exclusive to inter-company FINANCE. Sales reports summing `Sale.netAmount` continue to show base merchandise sales; the GFIN adjustment is additional revenue in the ledger.

`FinanceReceivable.commissionAmount` historically means a provider deduction, so it stores the 100 fee, not the commission income. The generic fee-percentage edit cannot overwrite a snapshot-backed GFIN settlement. Receipt JE clears cash plus the fixed fee upon completion. Receipt references now include the idempotency key so partial and final receipts do not collide on the journal reference unique index. Existing sale reversal sweeps the complete adjusted sale JE.

Regression coverage includes exact satang, imported/unknown origin, changed down percentage, unavailable/invalid quotes, POS payload, stale/missing preview rejection, nonzero cash down, other providers, partial/full receipt, void, and managed sales staff scoped quote access without settings permission. Database tests use `tools/test-db-vitest.sh` and disposable PostgreSQL only.

No production sale, receivable, or journal was changed by this patch. Deployment requires the additive `sale_gfin_calculation` migration before the new API. Old GFIN clients must refresh and obtain a quote before saving.

Stock/customer-down parity follow-up: stock and product detail used the canonical `Product.financePrice`, while POS initially selected the legacy finance price row. A stale 16,000 row with a 15,000 product price caused POS customer down of 1,900 instead of the stock quote's 900 for an iPhone 15 used/THAI. All three screens now use `getGfinSalePrice` (positive canonical finance price, otherwise the existing BESTCHOICE fallback). POS also rebuilds its canonical finance chip from that column, including when the mirror row is absent, so clicking the chip cannot restore a stale base. Three regression cases cover stale/missing rows and the absent-column fallback using the real stock hook/cell and POS calculator. Both the initial value and returning to the finance chip are checked.

Integration with main PR #1875: POS also passes the model's minimum down percentage into the shared calculator and snapshots/displays `downDiscountApplied`. This caps the applied subsidy at the minimum plan, matching stock and product detail when the customer selects a higher down percentage. A regression with submit price 22,500, base 15,000, minimum 30% and selected 40% requires actual customer down 2,300 (not the old 1,500). The original 19,400 example and its 0/1,300 customer-down cases remain unchanged.
