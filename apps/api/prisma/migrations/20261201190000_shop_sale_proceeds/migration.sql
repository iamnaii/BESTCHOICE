ALTER TABLE sales ADD COLUMN shop_sale_adjustment DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE sale_cost_snapshots ADD COLUMN gift_cost DECIMAL(12,2);

-- Old application revisions may continue serving sales during a rolling deployment.
CREATE FUNCTION capture_shop_sale_adjustment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.gfin_calculation->>'netTransferToShop' IS NOT NULL THEN
    NEW.shop_sale_adjustment := (NEW.gfin_calculation->>'netTransferToShop')::numeric
                              + (NEW.gfin_calculation->>'downAmountActual')::numeric - NEW.net_amount;
  ELSIF NEW.sale_type = 'INSTALLMENT' AND NEW.contract_id IS NOT NULL THEN
    SELECT COALESCE(store_commission, 0) INTO NEW.shop_sale_adjustment FROM contracts WHERE id = NEW.contract_id;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER capture_shop_sale_adjustment BEFORE INSERT OR UPDATE OF gfin_calculation, net_amount, contract_id ON sales
FOR EACH ROW EXECUTE FUNCTION capture_shop_sale_adjustment();

-- Activation can resolve a legacy contract's missing commission after inserting its sale.
CREATE FUNCTION capture_resolved_store_commission() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE sales SET shop_sale_adjustment = NEW.store_commission WHERE contract_id = NEW.id AND sale_type = 'INSTALLMENT';
  RETURN NEW;
END;
$$;
CREATE TRIGGER capture_resolved_store_commission AFTER UPDATE OF store_commission ON contracts
FOR EACH ROW WHEN (OLD.store_commission IS NULL AND NEW.store_commission IS NOT NULL)
EXECUTE FUNCTION capture_resolved_store_commission();

-- Historical settlements keep the original booked amount, including satang.
UPDATE sales
SET shop_sale_adjustment = (gfin_calculation->>'netTransferToShop')::numeric
                         + (gfin_calculation->>'downAmountActual')::numeric - net_amount
WHERE sale_type = 'EXTERNAL_FINANCE'
  AND gfin_calculation->>'netTransferToShop' IS NOT NULL
  AND gfin_calculation->>'downAmountActual' IS NOT NULL;

UPDATE sales s SET shop_sale_adjustment = c.store_commission
FROM contracts c WHERE s.contract_id = c.id AND s.sale_type = 'INSTALLMENT'
  AND c.store_commission IS NOT NULL;

-- Historical gift stock with no dated cost evidence remains unknown.
UPDATE sale_cost_snapshots sc SET gift_cost = 0
FROM sales s WHERE s.id = sc.sale_id AND cardinality(s.bundle_product_ids) = 0;

-- Use posted, sale-time evidence only when every gift can be accounted for.
WITH cash_gifts AS (
  SELECT s.id, SUM((j.metadata->>'inventoryCost')::numeric) AS cost
  FROM sales s JOIN journal_entries j ON j.metadata->>'saleId' = s.id
    AND j.metadata->>'productId' = ANY(s.bundle_product_ids)
  WHERE s.sale_type = 'CASH' AND j.status = 'POSTED' AND j.deleted_at IS NULL
    AND j.metadata->>'flow' = 'shop-cash-sale' AND j.metadata->>'inventoryCost' ~ '^[0-9]+([.][0-9]+)?$'
  GROUP BY s.id HAVING COUNT(*) = cardinality(s.bundle_product_ids)
    AND COUNT(DISTINCT j.metadata->>'productId') = cardinality(s.bundle_product_ids)
)
UPDATE sale_cost_snapshots sc SET gift_cost = cg.cost FROM cash_gifts cg WHERE cg.id = sc.sale_id;

WITH finance_gifts AS (
  SELECT s.id, SUM(l.debit) AS cost
  FROM sales s JOIN journal_entries j ON
    (s.sale_type = 'EXTERNAL_FINANCE' AND j.metadata->>'flow' = 'shop-external-finance-sale' AND j.metadata->>'saleId' = s.id)
    OR (s.sale_type = 'INSTALLMENT' AND j.metadata->>'flow' = 'shop-inventory-transfer-cogs' AND j.metadata->>'contractId' = s.contract_id)
  JOIN journal_lines l ON l.journal_entry_id = j.id
  WHERE j.status = 'POSTED' AND j.deleted_at IS NULL AND l.deleted_at IS NULL AND l.debit > 0
    AND (l.description LIKE 'ต้นทุนของแถม — ใบขาย %' OR l.description LIKE 'ต้นทุนของแถม (ผ่อน)%')
  GROUP BY s.id HAVING COUNT(DISTINCT j.id) = 1 AND COUNT(*) = cardinality(s.bundle_product_ids)
)
UPDATE sale_cost_snapshots sc SET gift_cost = fg.cost FROM finance_gifts fg WHERE fg.id = sc.sale_id;
