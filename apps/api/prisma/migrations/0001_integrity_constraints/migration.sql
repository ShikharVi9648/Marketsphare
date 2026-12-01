-- MarketSphere Initial Schema & Integrity Constraints (Assessment 03)
-- Enforces non-negative stock, reserved <= on_hand, and rating bounds at the DB level.

-- Note: Prisma creates tables from schema.prisma; this SQL adds database-level CHECK
-- constraints and partial indexes that Prisma schema syntax alone does not express.

ALTER TABLE "StockItem"
  ADD CONSTRAINT "chk_stock_on_hand_non_negative" CHECK ("onHand" >= 0),
  ADD CONSTRAINT "chk_stock_reserved_non_negative" CHECK ("reserved" >= 0),
  ADD CONSTRAINT "chk_stock_reserved_lte_on_hand" CHECK ("reserved" <= "onHand");

ALTER TABLE "StockReservation"
  ADD CONSTRAINT "chk_reservation_qty_positive" CHECK ("quantity" > 0);

ALTER TABLE "Review"
  ADD CONSTRAINT "chk_review_rating_range" CHECK ("rating" BETWEEN 1 AND 5);

ALTER TABLE "Sku"
  ADD CONSTRAINT "chk_sku_price_non_negative" CHECK ("priceCents" >= 0);

-- Composite index for fast storefront catalog search & filtering
CREATE INDEX IF NOT EXISTS "idx_product_published_category_title"
  ON "Product" ("isPublished", "category", "title");
