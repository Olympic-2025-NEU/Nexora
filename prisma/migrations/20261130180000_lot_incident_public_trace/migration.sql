-- SPDX-License-Identifier: AGPL-3.0-only
-- P14: customer lot incidents from public invoice QR + lot status audit
BEGIN;

CREATE TABLE sales.lot_incident (
  id uuid PRIMARY KEY,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  updated_at timestamptz(6) NOT NULL DEFAULT now(),
  incident_code text NOT NULL,
  order_trace_token_id uuid NOT NULL REFERENCES sales.order_trace_token(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL REFERENCES sales.sales_order(id) ON DELETE RESTRICT,
  invoice_item_id uuid NOT NULL REFERENCES sales.sales_order_line_lot(id) ON DELETE RESTRICT,
  batch_id uuid NOT NULL REFERENCES catalog.batch(id) ON DELETE RESTRICT,
  issue_type text NOT NULL CHECK (issue_type IN (
    'damaged', 'expired', 'packaging_quantity', 'counterfeit_suspect', 'other'
  )),
  affected_quantity numeric(20,3) NOT NULL CHECK (affected_quantity > 0),
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 1000),
  reporter_name text NOT NULL CHECK (char_length(reporter_name) BETWEEN 1 AND 120),
  reporter_contact text NOT NULL CHECK (char_length(reporter_contact) BETWEEN 1 AND 120),
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN (
    'submitted', 'investigating', 'resolved', 'rejected'
  )),
  resolution_note text,
  resolved_by_sub text,
  CONSTRAINT uq_lot_incident_code UNIQUE (incident_code)
);

CREATE INDEX idx_lot_incident_batch ON sales.lot_incident(batch_id, created_at DESC);
CREATE INDEX idx_lot_incident_status ON sales.lot_incident(status, created_at DESC);
CREATE INDEX idx_lot_incident_token_item ON sales.lot_incident(order_trace_token_id, invoice_item_id);

CREATE TABLE sales.lot_incident_evidence (
  id uuid PRIMARY KEY,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  incident_id uuid NOT NULL REFERENCES sales.lot_incident(id) ON DELETE RESTRICT,
  file_path text NOT NULL,
  file_type text NOT NULL CHECK (file_type IN ('image', 'video')),
  checksum_sha256 char(64) NOT NULL
);

CREATE INDEX idx_lot_incident_evidence_incident ON sales.lot_incident_evidence(incident_id);

CREATE TABLE sales.lot_status_audit (
  id uuid PRIMARY KEY,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  batch_id uuid NOT NULL REFERENCES catalog.batch(id) ON DELETE RESTRICT,
  previous_status text NOT NULL,
  new_status text NOT NULL CHECK (new_status IN (
    'available', 'restricted', 'inspect', 'quarantined', 'recalled'
  )),
  reason text NOT NULL,
  triggered_by_incident_id uuid REFERENCES sales.lot_incident(id) ON DELETE SET NULL,
  changed_by_sub text NOT NULL
);

CREATE INDEX idx_lot_status_audit_batch ON sales.lot_status_audit(batch_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE ON sales.lot_incident TO app_runtime;
GRANT SELECT, INSERT ON sales.lot_incident_evidence TO app_runtime;
GRANT SELECT, INSERT ON sales.lot_status_audit TO app_runtime;

-- Extend batch quality_status to include quarantined/recalled (incident resolution).
ALTER TABLE catalog.batch
  DROP CONSTRAINT IF EXISTS batch_quality_status_check;
ALTER TABLE catalog.batch
  ADD CONSTRAINT batch_quality_status_check CHECK (
    quality_status IN ('available', 'restricted', 'inspect', 'quarantined', 'recalled')
  );

COMMIT;
