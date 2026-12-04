-- SPDX-License-Identifier: AGPL-3.0-only
-- Partner link health-check + mutual confirmation (pending → active).

ALTER TABLE system.partner_connection
  DROP CONSTRAINT IF EXISTS partner_connection_status_check;

ALTER TABLE system.partner_connection
  ADD CONSTRAINT partner_connection_status_check
  CHECK (status IN ('pending', 'active', 'rotating', 'disabled'));

ALTER TABLE system.partner_connection
  ADD COLUMN IF NOT EXISTS pending_role text
    CHECK (pending_role IS NULL OR pending_role IN ('initiator', 'responder')),
  ADD COLUMN IF NOT EXISTS requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS responded_at timestamptz;
