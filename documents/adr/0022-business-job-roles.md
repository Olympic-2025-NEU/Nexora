# ADR 0022 — Business job roles (warehouse / cashier)

**Status:** Accepted  
**Date:** 2026-11-30  
**Supersedes (partial):** [0018](./0018-rbac-multi-job-roles.md) fixed role *codes* and matrix; multi-assign membership and “no dynamic permission editor” remain.

## Context

ADR 0018 introduced eight fine-grained technical roles (`catalog_manager`, `inventory_clerk`, `stocktake_clerk`, `sales_clerk`, `issue_approver`, …). Operators needed business-aligned roles: warehouse staff create and submit documents; warehouse managers approve and maintain catalog masters; cashiers run POS; administrators hold full human rights (including approval). Separating “catalog manager” from warehouse management did not match operations. Administrator was intentionally denied `workflow:approval:*`, which conflicted with nav and with “admin has every operational right.”

## Decision

1. **Fixed business role codes** (still no dynamic permission editor):  
   `administrator`, `warehouse_staff`, `warehouse_manager`, `cashier`, `auditor`.
2. **Capability map** (see `platform/access/policy.ts` and `security.md`):
   - `warehouse_staff` — trading create/submit/confirm (receipt, issue, transfer, receiving, stocktake); no approval decide; no catalog manage.
   - `warehouse_manager` — staff capabilities + `workflow:approval:*` + catalog/category/uom/price/product + quality.
   - `cashier` — POS / sale / sales orders.
   - `administrator` — every human action, including approval read/decide and **self-approve**; federation M2M remains partner-only.
3. **MFA (TOTP)** for `administrator` and `warehouse_manager`.
4. **Flowable** candidate groups: `warehouse_manager,administrator`.
5. **Migration** of retired codes and legacy labels as documented in `security.md` / SQL migration `20261130140000_business_job_roles`.

## Consequences

- Members UI and Keycloak realm roles use the five codes.
- Policy tests assert administrator **can** decide approvals.
- SoD `creator ≠ approver` remains for `warehouse_manager`; waived for `administrator`.
- Docs/runbooks that still mention ADR 0018 codes should be read through this ADR.
