-- 078_fix_zero_branch_prices.sql
-- Data repair: restore branch prices that were zeroed out on 2026-12-02.
--
-- What happened: editing a product in the admin matches variants BY NAME
-- (ProductsService.update), so saving a product whose variant name changed
-- deactivates the old variant and creates a brand new one. The new variant's
-- branch_prices were written with price = 0.
--
-- Affected: 4 variants created between 13:46 and 13:48 UTC on 2026-12-02 for
-- business ff4c1c73-3604-4fef-b9f6-34dabf5f150f (Keperí blanco franco,
-- Blue & bacon, "Queso, queso, queso, queso", Margherita).
--
-- The real price is recovered from the deactivated twin variant of the same
-- product and the same branch — NOT from base_price, which can differ
-- (Blue & bacon: base_price 85, actual Central price 80).
--
-- NOT covered here: "La mediterranea". Its zero price dates back to
-- 2026-08-11 and has no deactivated twin to recover from — see step 4.
--
-- Apply manually in the Supabase SQL Editor.

-- ---------------------------------------------------------------------------
-- STEP 1 — Preview. Run this alone first and check the numbers.
-- ---------------------------------------------------------------------------

SELECT p.name                AS product,
       b.name                AS branch,
       v_old.name            AS old_variant,
       bp_old.price          AS price_to_restore,
       v_new.name            AS current_variant,
       bp_new.price          AS current_price,
       v_new.base_price      AS current_base_price,
       v_new.created_at      AS variant_created_at
FROM branch_prices bp_new
JOIN product_variants v_new ON v_new.id = bp_new.variant_id
JOIN products p             ON p.id = v_new.product_id
JOIN branches b             ON b.id = bp_new.branch_id
JOIN product_variants v_old ON v_old.product_id = v_new.product_id
                           AND v_old.id <> v_new.id
                           AND NOT v_old.is_active
JOIN branch_prices bp_old   ON bp_old.variant_id = v_old.id
                           AND bp_old.branch_id = bp_new.branch_id
WHERE v_new.business_id = 'ff4c1c73-3604-4fef-b9f6-34dabf5f150f'
  AND v_new.is_active
  AND bp_new.price = 0
  AND bp_old.price > 0
ORDER BY p.name, b.name;

-- ---------------------------------------------------------------------------
-- STEP 2 — Apply. Only run this once the preview above looks right.
-- ---------------------------------------------------------------------------

BEGIN;

WITH recovered AS (
    -- DISTINCT ON keeps a single source row per branch_price: if a product has
    -- more than one deactivated variant, the most recent one wins.
    SELECT DISTINCT ON (bp_new.id)
           bp_new.id  AS branch_price_id,
           bp_old.price AS recovered_price
    FROM branch_prices bp_new
    JOIN product_variants v_new ON v_new.id = bp_new.variant_id
    JOIN product_variants v_old ON v_old.product_id = v_new.product_id
                               AND v_old.id <> v_new.id
                               AND NOT v_old.is_active
    JOIN branch_prices bp_old   ON bp_old.variant_id = v_old.id
                               AND bp_old.branch_id = bp_new.branch_id
    WHERE v_new.business_id = 'ff4c1c73-3604-4fef-b9f6-34dabf5f150f'
      AND v_new.is_active
      AND bp_new.price = 0
      AND bp_old.price > 0
    ORDER BY bp_new.id, v_old.created_at DESC
)
UPDATE branch_prices bp
SET price = r.recovered_price
FROM recovered r
WHERE bp.id = r.branch_price_id;

-- Expected: UPDATE 4 — same row count as the preview. If it differs, ROLLBACK.

COMMIT;

-- ---------------------------------------------------------------------------
-- STEP 3 — Verify. Should return only "La mediterranea".
-- ---------------------------------------------------------------------------

SELECT p.name AS product, v.name AS variant, b.name AS branch, bp.price
FROM branch_prices bp
JOIN product_variants v ON v.id = bp.variant_id
JOIN products p         ON p.id = v.product_id
JOIN branches b         ON b.id = bp.branch_id
WHERE v.business_id = 'ff4c1c73-3604-4fef-b9f6-34dabf5f150f'
  AND v.is_active
  AND bp.price = 0
ORDER BY p.name;

-- ---------------------------------------------------------------------------
-- STEP 4 — "La mediterranea", manual. Replace <PRICE> with the price the
-- client confirms, then run it.
-- ---------------------------------------------------------------------------

-- UPDATE branch_prices bp
-- SET price = <PRICE>
-- FROM product_variants v
-- JOIN products p ON p.id = v.product_id
-- WHERE bp.variant_id = v.id
--   AND v.business_id = 'ff4c1c73-3604-4fef-b9f6-34dabf5f150f'
--   AND v.is_active
--   AND p.name = 'La mediterranea'
--   AND bp.price = 0;
