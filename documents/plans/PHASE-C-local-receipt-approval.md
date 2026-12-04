<!-- SPDX-License-Identifier: AGPL-3.0-only -->
# Phase C (follow-up) — SoD duyệt phiếu nhập NCC lẻ

**Status:** Planned — **not** in Warehouse/Sales IA slice B  
**Depends on:** Slice B complete (nav + partner-outbound + default warehouse seed)

## Goal

Align **local** `goods_receipt` (NCC lẻ / inbound `sourceKind=local`) with warehouse SoD used on B2B outbound:

| Path | Behaviour |
| --- | --- |
| Clerk create | `inventory_clerk` → `draft` |
| Optional approve | `issue_approver` or designated inbound approver (≠ creator) → `pending_approval` → `approved` |
| Confirm / post | Clerk or admin confirms → stock **+** (`stockEffect: receipt`) |
| Admin fast path | Administrator may create+confirm in one controlled action (audit retained) |

**Out of scope for Phase C:** Nexora `receiving_confirmation` (already has actual-qty confirm). Do not reuse partner federation for LocalSupplier.

## Work items (when scheduled)

1. Domain/DOCUMENT_RULES for `goods_receipt` approval states (or lightweight internal approval without Flowable if product chooses).
2. `platform/access/policy.ts` actions + membership checks.
3. Inbound UI: show approve/confirm CTA by role; admin self-post path.
4. Battery tests: SoD rejection when creator == approver; stock only after confirm; idempotent confirm.

## Explicit non-goals

- Do not merge LocalSupplier into `system.partner`.
- Do not give `sales_clerk` receipt confirm rights by default.
