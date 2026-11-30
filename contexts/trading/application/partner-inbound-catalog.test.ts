// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { test } from "node:test";
import fixture from "@/contracts/events/fixtures/a-to-b-transfer-announced.json";
import type { Announcement } from "./inbound-announcements";

test("transfer announced fixture carries productSnapshot name/sku", () => {
  const lot = (fixture as Announcement).lots[0]!;
  assert.equal(lot.productSnapshot?.name, "Demo Product A");
  assert.equal(lot.productSnapshot?.sku, "SKU-A-001");
});
