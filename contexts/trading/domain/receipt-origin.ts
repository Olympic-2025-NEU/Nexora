// SPDX-License-Identifier: AGPL-3.0-only
import { DomainError } from "../../../platform/kernel/errors";

/** Each inbound confirmation owns its stock lot, even when supplier and source code repeat. */
export function assertReceiptOrigin(input: {
  supplierId: string | null;
  sourcePartnerId: string | null;
  boundSupplierId: string | null;
}) {
  const { supplierId, sourcePartnerId, boundSupplierId } = input;
  if (sourcePartnerId || (boundSupplierId && boundSupplierId !== supplierId)) {
    throw new DomainError("RECEIPT_LOT_SOURCE_MISMATCH", 409);
  }
}
