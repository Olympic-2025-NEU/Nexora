// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canDecideApproval,
  hasScope,
  WAREHOUSE_MANAGER_ROLE,
} from "./approval-request";

describe("hasScope", () => {
  const actor = {
    sub: "approver",
    active: true,
    roles: [WAREHOUSE_MANAGER_ROLE],
    warehouseIds: ["a", "b"],
  };
  it("allows matching warehouse scope and role", () => {
    assert.ok(hasScope(actor, ["a", "b"], WAREHOUSE_MANAGER_ROLE));
  });
  it("denies incomplete warehouse scope", () => {
    assert.equal(hasScope(actor, ["a", "missing"], WAREHOUSE_MANAGER_ROLE), false);
  });
  it("denies inactive actor", () => {
    assert.equal(hasScope({ ...actor, active: false }, ["a"], WAREHOUSE_MANAGER_ROLE), false);
  });
  it("denies empty warehouse list for non-admin", () => {
    assert.equal(hasScope(actor, [], WAREHOUSE_MANAGER_ROLE), false);
  });
  it("denies missing required role", () => {
    assert.equal(hasScope({ ...actor, roles: ["auditor"] }, ["a"], WAREHOUSE_MANAGER_ROLE), false);
  });
  it("allows administrator without warehouse scope", () => {
    assert.ok(hasScope({
      sub: "admin",
      active: true,
      roles: ["administrator"],
      warehouseIds: [],
    }, ["a", "b"], WAREHOUSE_MANAGER_ROLE));
  });
});

describe("canDecideApproval", () => {
  it("allows warehouse_manager with scope", () => {
    assert.ok(canDecideApproval({
      sub: "mgr",
      active: true,
      roles: [WAREHOUSE_MANAGER_ROLE],
      warehouseIds: ["wh-1"],
    }, ["wh-1"]));
  });
  it("allows administrator without scope", () => {
    assert.ok(canDecideApproval({
      sub: "admin",
      active: true,
      roles: ["administrator"],
      warehouseIds: [],
    }, ["wh-1"]));
  });
  it("denies cashier", () => {
    assert.equal(canDecideApproval({
      sub: "c",
      active: true,
      roles: ["cashier"],
      warehouseIds: ["wh-1"],
    }, ["wh-1"]), false);
  });
});
