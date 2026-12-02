ALTER TABLE "shop_report_jobs"
  DROP CONSTRAINT "shop_report_jobs_event_check",
  ADD CONSTRAINT "shop_report_jobs_event_check" CHECK ("event" IN ('shop.intake', 'shop.daily', 'shop.product_edited'));
