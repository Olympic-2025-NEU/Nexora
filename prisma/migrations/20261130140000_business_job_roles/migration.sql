-- SPDX-License-Identifier: AGPL-3.0-only
-- Migrate ADR 0018 technical job roles → business roles (dedupe-safe).

ALTER TABLE "system"."membership_role"
  DROP CONSTRAINT IF EXISTS "membership_role_role_check";

ALTER TABLE "system"."membership"
  DROP CONSTRAINT IF EXISTS "membership_role_primary_check";

-- Rebuild membership_role from distinct mapped codes (avoids PK collisions
-- when inventory_clerk + stocktake_clerk both become warehouse_staff).
CREATE TEMP TABLE "_membership_role_mapped" AS
SELECT DISTINCT
  "membership_id",
  CASE "role"
    WHEN 'catalog_manager' THEN 'warehouse_manager'
    WHEN 'issue_approver' THEN 'warehouse_manager'
    WHEN 'quality_officer' THEN 'warehouse_manager'
    WHEN 'inventory_clerk' THEN 'warehouse_staff'
    WHEN 'stocktake_clerk' THEN 'warehouse_staff'
    WHEN 'sales_clerk' THEN 'cashier'
    WHEN 'staff' THEN 'warehouse_staff'
    WHEN 'approver' THEN 'warehouse_manager'
    WHEN 'viewer' THEN 'auditor'
    ELSE "role"
  END AS "role"
FROM "system"."membership_role";

DELETE FROM "system"."membership_role";

INSERT INTO "system"."membership_role" ("membership_id", "role")
SELECT "membership_id", "role"
FROM "_membership_role_mapped"
WHERE "role" IN (
  'administrator',
  'warehouse_staff',
  'warehouse_manager',
  'cashier',
  'auditor'
);

DROP TABLE "_membership_role_mapped";

-- Rewrite denormalized primary membership.role
UPDATE "system"."membership"
SET "role" = CASE "role"
  WHEN 'catalog_manager' THEN 'warehouse_manager'
  WHEN 'issue_approver' THEN 'warehouse_manager'
  WHEN 'quality_officer' THEN 'warehouse_manager'
  WHEN 'inventory_clerk' THEN 'warehouse_staff'
  WHEN 'stocktake_clerk' THEN 'warehouse_staff'
  WHEN 'sales_clerk' THEN 'cashier'
  WHEN 'staff' THEN 'warehouse_staff'
  WHEN 'approver' THEN 'warehouse_manager'
  WHEN 'viewer' THEN 'auditor'
  ELSE "role"
END
WHERE "role" IN (
  'catalog_manager',
  'issue_approver',
  'quality_officer',
  'inventory_clerk',
  'stocktake_clerk',
  'sales_clerk',
  'staff',
  'approver',
  'viewer'
);

ALTER TABLE "system"."membership_role"
  ADD CONSTRAINT "membership_role_role_check" CHECK (
    "role" IN (
      'administrator',
      'warehouse_staff',
      'warehouse_manager',
      'cashier',
      'auditor'
    )
  );

ALTER TABLE "system"."membership"
  ADD CONSTRAINT "membership_role_primary_check" CHECK (
    "role" IN (
      'administrator',
      'warehouse_staff',
      'warehouse_manager',
      'cashier',
      'auditor'
    )
  );
