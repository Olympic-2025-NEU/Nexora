// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { test } from "node:test";
import { assertReceiptOrigin } from "./receipt-origin";

test("a batch bound to one supplier cannot be claimed by another", () => {
  const origin = { sourcePartnerId: null, boundSupplierId: "supplier-a" };
  assert.throws(() => assertReceiptOrigin({ ...origin, supplierId: "supplier-b" }),
    { code: "RECEIPT_LOT_SOURCE_MISMATCH" });
  assert.throws(() => assertReceiptOrigin({ ...origin, supplierId: null }),
    { code: "RECEIPT_LOT_SOURCE_MISMATCH" });
  assert.doesNotThrow(() => assertReceiptOrigin({ ...origin, supplierId: "supplier-a" }));
});

test("federated lots cannot be claimed by a local supplier", () => {
  assert.throws(() => assertReceiptOrigin({ supplierId: "supplier-a", sourcePartnerId: "partner-b",
    boundSupplierId: null }),
  { code: "RECEIPT_LOT_SOURCE_MISMATCH" });
  assert.doesNotThrow(() => assertReceiptOrigin({ supplierId: null, sourcePartnerId: null,
    boundSupplierId: null }));
});
