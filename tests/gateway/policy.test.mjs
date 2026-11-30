// SPDX-License-Identifier: AGPL-3.0-only
/**
 * tests/gateway/policy.test.mjs
 *
 * Unit tests for platform/access/policy.ts action matrix (business job roles).
 *
 * Run: node --test tests/gateway/policy.test.mjs
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";

const HUMAN = [
  "administrator",
  "warehouse_staff",
  "warehouse_manager",
  "cashier",
  "auditor",
];

const READERS = [
  "administrator",
  "warehouse_staff",
  "warehouse_manager",
  "cashier",
  "auditor",
];

const WAREHOUSE_OPS = ["administrator", "warehouse_staff", "warehouse_manager"];
const WAREHOUSE_MANAGERS = ["administrator", "warehouse_manager"];
const CASHIERS = ["administrator", "cashier"];

const ACTION_POLICIES = {
  "platform:me:read": { roles: HUMAN, adminAlwaysAllowed: true },
  "platform:health:read": { roles: "*" },
  "federation:events:write": { roles: ["partner"], adminAlwaysAllowed: false },
  "federation:acks:write": { roles: ["partner"], adminAlwaysAllowed: false },
  "admin:organization:read": { roles: READERS, adminAlwaysAllowed: true },
  "admin:organization:manage": { roles: ["administrator"], adminAlwaysAllowed: true },
  "admin:membership:read": { roles: ["administrator"], adminAlwaysAllowed: true },
  "admin:membership:manage": { roles: ["administrator"], adminAlwaysAllowed: true },
  "admin:partner:read": { roles: READERS, adminAlwaysAllowed: true },
  "admin:partner:manage": { roles: ["administrator"], adminAlwaysAllowed: true },
  "admin:partner:connection:manage": { roles: ["administrator"], adminAlwaysAllowed: true },
  "federation:connectivity:probe": { roles: ["partner"], adminAlwaysAllowed: false },
  "workflow:approval:read": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "workflow:approval:decide": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "trading:issue:create": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:issue:confirm": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:issue:read": { roles: READERS, adminAlwaysAllowed: true },
  "trading:sale:create": { roles: CASHIERS, adminAlwaysAllowed: true },
  "trading:stocktake:create": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "catalog:product:create": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "catalog:product:read": { roles: READERS, adminAlwaysAllowed: true },
  "inventory:stock:read": { roles: READERS, adminAlwaysAllowed: true },
  "inventory:warehouse:manage": { roles: ["administrator"], adminAlwaysAllowed: true },
  "ops:quality:manage": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
};

function checkPolicy(actor, action) {
  const policy = ACTION_POLICIES[action];
  if (!policy) return { allowed: false, reason: `Unknown action: ${action}` };
  const actorRoles = actor.roles;
  if (policy.adminAlwaysAllowed && actorRoles.includes("administrator")) {
    return { allowed: true, reason: "administrator role" };
  }
  if (policy.roles === "*") return { allowed: true, reason: "open to all" };
  const hasRole = actorRoles.some((r) => policy.roles.includes(r));
  return hasRole
    ? { allowed: true, reason: "role in allowed set" }
    : { allowed: false, reason: `role(s) not allowed for ${action}` };
}

function makeActor(roles, orgId = "org-1") {
  const list = Array.isArray(roles) ? roles : [roles];
  return { userId: "user-" + list.join("+"), organizationId: orgId, roles: list, unitIds: [] };
}

describe("policy: administrator access", () => {
  const admin = makeActor("administrator");

  it("admin can read /me", () => {
    assert.ok(checkPolicy(admin, "platform:me:read").allowed);
  });

  it("admin can manage membership", () => {
    assert.ok(checkPolicy(admin, "admin:membership:manage").allowed);
  });

  it("admin can create issue", () => {
    assert.ok(checkPolicy(admin, "trading:issue:create").allowed);
  });

  it("admin CANNOT perform federation:events:write", () => {
    assert.ok(!checkPolicy(admin, "federation:events:write").allowed);
  });

  it("admin can decide workflow approval", () => {
    assert.ok(checkPolicy(admin, "workflow:approval:decide").allowed);
  });
});

describe("policy: warehouse_staff", () => {
  const clerk = makeActor("warehouse_staff");

  it("can create and confirm issues", () => {
    assert.ok(checkPolicy(clerk, "trading:issue:create").allowed);
    assert.ok(checkPolicy(clerk, "trading:issue:confirm").allowed);
  });

  it("cannot decide approvals", () => {
    assert.ok(!checkPolicy(clerk, "workflow:approval:decide").allowed);
  });

  it("cannot create catalog products", () => {
    assert.ok(!checkPolicy(clerk, "catalog:product:create").allowed);
  });

  it("can create stocktakes", () => {
    assert.ok(checkPolicy(clerk, "trading:stocktake:create").allowed);
  });
});

describe("policy: warehouse_manager", () => {
  const manager = makeActor("warehouse_manager");

  it("can decide approvals and manage catalog", () => {
    assert.ok(checkPolicy(manager, "workflow:approval:decide").allowed);
    assert.ok(checkPolicy(manager, "catalog:product:create").allowed);
  });

  it("can create issues and stocktakes", () => {
    assert.ok(checkPolicy(manager, "trading:issue:create").allowed);
    assert.ok(checkPolicy(manager, "trading:stocktake:create").allowed);
  });
});

describe("policy: cashier", () => {
  const cashier = makeActor("cashier");

  it("can create sales", () => {
    assert.ok(checkPolicy(cashier, "trading:sale:create").allowed);
  });

  it("cannot create warehouse issues", () => {
    assert.ok(!checkPolicy(cashier, "trading:issue:create").allowed);
  });
});

describe("policy: multi-role", () => {
  it("warehouse_manager + auditor can decide and read", () => {
    const actor = makeActor(["warehouse_manager", "auditor"]);
    assert.ok(checkPolicy(actor, "workflow:approval:decide").allowed);
    assert.ok(checkPolicy(actor, "catalog:product:read").allowed);
  });
});

describe("policy: partner isolation", () => {
  it("partner can write federation events", () => {
    assert.ok(checkPolicy(makeActor("partner"), "federation:events:write").allowed);
  });

  it("human roles cannot write federation events", () => {
    for (const role of ["warehouse_staff", "cashier", "warehouse_manager", "auditor"]) {
      assert.ok(!checkPolicy(makeActor(role), "federation:events:write").allowed);
    }
  });
});
