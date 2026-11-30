<!-- SPDX-License-Identifier: AGPL-3.0-only -->
# Runbook — M01 provisioning (business job roles / ADR 0022)

## Prerequisites

- Stack from `phase-04`/`phase-05` with Keycloak + gateway + PG.
- mkcert HTTPS recommended (`PUBLIC_BASE_URL=https://localhost:19443`).
- Users with `administrator` or `warehouse_manager` must complete TOTP (MFA) before G05 UI demo.

## Job roles (multi-assign)

Fixed codes (min 1 per membership):

| Code | Purpose |
|------|---------|
| `administrator` | Full human rights (org/members/partners/catalog/trading/approve/confirm/POS); self-approve allowed |
| `warehouse_staff` | Create/submit/confirm inbound/outbound/transfer/stocktake; no approval decide; no catalog manage |
| `warehouse_manager` | Staff + approve goods issue + catalog/UOM/category/price/product + quality |
| `cashier` | POS / sale / sales orders |
| `auditor` | Broad read-only |

Never use retired codes (`catalog_manager`, `inventory_clerk`, …) or legacy `staff` | `approver` | `viewer` on new invites (migration expands them once).

Invite/PATCH body uses **`roles: string[]`** (not a single `role`).

## Bootstrap organization + membership

```bash
# Inside Compose network or with DATABASE_URL / OIDC_BASE_URL set
node deploy/scripts/seed-system.mjs
```

Optional partner stub (no secrets):

```bash
SEED_PARTNER_ISSUER=https://partner.example/realms/nexora \
SEED_PARTNER_CODE=ORG-B \
SEED_PARTNER_NAME="Partner B" \
node deploy/scripts/seed-system.mjs
```

Seed is idempotent — safe to run twice. Ensure Keycloak bootstrap has created realm roles for all job codes (`deploy/keycloak/bootstrap.mjs`).

### Default warehouse (required for ops)

`seed-system.mjs` also creates an idempotent default warehouse `WH-{INSTANCE_ID}` and assigns `membership_warehouse` to non-admin job roles (`warehouse_staff`, `warehouse_manager`, `cashier`, …). Without this scope, clerks see an empty warehouse list and cannot create inbound/outbound documents. Administrators have instance-wide warehouse scope. Demo catalog seed (`seed-catalog.mjs`) reuses the same warehouse code/id and may add opening stock — it is not required for the warehouse master itself.

## Admin invite (no open JIT)

1. As Administrator, `POST /api/v1/members` with `{ username, displayName, email?, roles: ["cashier", ...] }` (at least one role).
2. ERP authenticates to Keycloak Admin (`KC_BOOTSTRAP_ADMIN_*` + `OIDC_BASE_URL`), creates the user when missing (temporary password + `UPDATE_PASSWORD`; `CONFIGURE_TOTP` when roles include `administrator` or `warehouse_manager`), assigns **all** matching realm roles, and inserts `system.membership` + `system.membership_role` as **active**.
3. Response may include `provisionalPassword` **once** when the Keycloak user was created — copy it out-of-band; it is never stored in the app DB.
4. Re-inviting an existing username that already has membership → **409 MEMBERSHIP_EXISTS**. JWT without membership still → **403 MEMBERSHIP_NOT_FOUND**.
5. `PATCH` `{ roles, status, … }` best-effort syncs Keycloak realm roles (replace managed set) and enable/disable.

Example invite (warehouse ops + catalog):

```json
{
  "username": "kho.a",
  "displayName": "Kho A",
  "roles": ["warehouse_manager"]
}
```

Staff-only:

```json
{
  "username": "nv.kho",
  "displayName": "NV Kho",
  "roles": ["warehouse_staff"]
}
```

## Partner connection

See partner-link runbooks / tutorial-ab-connect for A↔B handshake. Membership roles do not replace partner M2M credentials.
