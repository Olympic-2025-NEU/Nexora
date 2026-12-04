-- SPDX-License-Identifier: AGPL-3.0-only
-- Keep local-supplier receipts separate from each other and from federated lots.
ALTER TABLE catalog.batch
  ADD COLUMN source_local_supplier_id uuid,
  ADD COLUMN supplier_lot_code text,
  ADD COLUMN inbound_source_key text;

ALTER TABLE catalog.batch
  ADD CONSTRAINT batch_source_local_supplier_id_fkey
    FOREIGN KEY (source_local_supplier_id) REFERENCES catalog.local_supplier(id) ON DELETE RESTRICT,
  ADD CONSTRAINT ck_batch_one_source
    CHECK (source_partner_id IS NULL OR source_local_supplier_id IS NULL),
  ADD CONSTRAINT ck_batch_supplier_lot_source
    CHECK (supplier_lot_code IS NULL OR source_local_supplier_id IS NOT NULL),
  ADD CONSTRAINT ck_batch_supplier_lot_length
    CHECK (supplier_lot_code IS NULL OR length(trim(supplier_lot_code)) BETWEEN 1 AND 80);

-- Backfill only unambiguous confirmed history. Mixed or unknown origins stay unassigned
-- so the application cannot silently claim a supplier for historical stock.
WITH unambiguous AS (
  SELECT line.batch_id,
    max(detail.local_supplier_id::text)::uuid AS supplier_id
  FROM trading.document_line line
  JOIN trading.document document ON document.id = line.document_id
  LEFT JOIN trading.receipt_detail detail ON detail.document_id = document.id
  WHERE document.document_type = 'goods_receipt' AND document.status = 'confirmed'
  GROUP BY line.batch_id
  HAVING bool_and(detail.local_supplier_id IS NOT NULL)
    AND count(DISTINCT detail.local_supplier_id) = 1
)
UPDATE catalog.batch batch
SET source_local_supplier_id = unambiguous.supplier_id
FROM unambiguous
WHERE batch.id = unambiguous.batch_id AND batch.source_partner_id IS NULL;

CREATE INDEX idx_batch_supplier_lot
  ON catalog.batch(product_variant_id, source_local_supplier_id, supplier_lot_code);
CREATE INDEX idx_batch_local_supplier
  ON catalog.batch(source_local_supplier_id);

-- Separate stock lots may share the same upstream issuer-qualified origin.
ALTER TABLE catalog.batch DROP CONSTRAINT batch_origin_key;
CREATE INDEX idx_batch_origin ON catalog.batch(origin_issuer_instance_id, origin_lot_id);
CREATE UNIQUE INDEX batch_inbound_source_key_key ON catalog.batch(inbound_source_key);

ALTER TABLE federation.identity_mapping ADD COLUMN source_line_id uuid;
ALTER TABLE federation.identity_mapping DROP CONSTRAINT uq_identity_sender_origin;
CREATE INDEX idx_identity_sender_origin ON federation.identity_mapping
  (sender_instance_id, sender_batch_id, origin_issuer_instance_id, origin_lot_id);
CREATE UNIQUE INDEX uq_identity_inbox_line ON federation.identity_mapping
  (source_message_id, source_line_id);
