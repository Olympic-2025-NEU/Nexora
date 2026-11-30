// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Application-level policy matrix for Nexora (business job roles).
 *
 * Job roles (membership, multi-assign):
 *   administrator | warehouse_staff | warehouse_manager | cashier | auditor
 *
 * Synthetic: partner (M2M) | public
 *
 * Enforced at application boundary — not UI-only.
 * Action naming: "<module>:<resource>:<verb>"
 *
 * Administrator has every human action (including approval decide / self-approve
 * at the workflow layer). Federation M2M remains partner-only.
 */

import type { Actor } from "../identity/actor.js";

export type NexoraRole =
  | "administrator"
  | "warehouse_staff"
  | "warehouse_manager"
  | "cashier"
  | "auditor"
  | "partner"
  | "public";

/** Authenticated human job roles (excludes partner/public). */
const HUMAN: NexoraRole[] = [
  "administrator",
  "warehouse_staff",
  "warehouse_manager",
  "cashier",
  "auditor",
];

const READERS: NexoraRole[] = [
  "administrator",
  "warehouse_staff",
  "warehouse_manager",
  "cashier",
  "auditor",
];

/** Warehouse ops: create/submit/confirm documents (not approval decide). */
const WAREHOUSE_OPS: NexoraRole[] = [
  "administrator",
  "warehouse_staff",
  "warehouse_manager",
];

/** Approve / catalog / quality masters. */
const WAREHOUSE_MANAGERS: NexoraRole[] = [
  "administrator",
  "warehouse_manager",
];

const CASHIERS: NexoraRole[] = [
  "administrator",
  "cashier",
];

interface ActionPolicy {
  roles: NexoraRole[] | "*";
  /** When true, administrator is always allowed (human actions). */
  adminAlwaysAllowed?: boolean;
}

const ACTION_POLICIES: Record<string, ActionPolicy> = {
  // --- Platform ---
  "platform:me:read": { roles: HUMAN, adminAlwaysAllowed: true },
  "platform:health:read": { roles: "*" },
  "platform:audit:read": { roles: ["administrator"], adminAlwaysAllowed: true },
  "platform:operations:retry": { roles: ["administrator"], adminAlwaysAllowed: true },

  // --- Federation (M2M partner only) ---
  "federation:events:write": { roles: ["partner"], adminAlwaysAllowed: false },
  "federation:acks:write": { roles: ["partner"], adminAlwaysAllowed: false },
  "federation:connectivity:probe": { roles: ["partner"], adminAlwaysAllowed: false },

  // --- Admin / M01 ---
  "admin:organization:read": { roles: READERS, adminAlwaysAllowed: true },
  "admin:organization:manage": { roles: ["administrator"], adminAlwaysAllowed: true },
  "admin:membership:read": { roles: ["administrator"], adminAlwaysAllowed: true },
  "admin:membership:manage": { roles: ["administrator"], adminAlwaysAllowed: true },
  "admin:partner:read": { roles: READERS, adminAlwaysAllowed: true },
  "admin:partner:manage": { roles: ["administrator"], adminAlwaysAllowed: true },
  "admin:partner:connection:manage": { roles: ["administrator"], adminAlwaysAllowed: true },

  // --- Workflow (issue approval) ---
  "workflow:approval:read": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "workflow:approval:decide": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },

  // --- Trading ---
  "trading:history:read": { roles: READERS, adminAlwaysAllowed: true },
  "trading:receipt:read": { roles: READERS, adminAlwaysAllowed: true },
  "trading:receipt:create": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:receipt:edit": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:receipt:submit": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:receipt:approve": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "trading:receipt:reject": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "trading:receipt:confirm": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:receipt:cancel": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  // ADR 0020 — retail / non-Nexora suppliers (not system.Partner)
  "trading:local-supplier:read": { roles: READERS, adminAlwaysAllowed: true },
  "trading:local-supplier:manage": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:inbound:read": { roles: READERS, adminAlwaysAllowed: true },
  "trading:issue:read": { roles: READERS, adminAlwaysAllowed: true },
  "trading:issue:create": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:issue:edit": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:issue:submit": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:issue:confirm": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:issue:cancel": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:transfer:read": { roles: READERS, adminAlwaysAllowed: true },
  "trading:transfer:create": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:transfer:confirm": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:transfer:cancel": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:receiving:read": { roles: READERS, adminAlwaysAllowed: true },
  "trading:receiving:create": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:receiving:update": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:receiving:confirm": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:receiving:cancel": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:stocktake:read": { roles: READERS, adminAlwaysAllowed: true },
  "trading:stocktake:create": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:stocktake:update": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:stocktake:confirm": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:stocktake:cancel": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trading:sale:read": { roles: READERS, adminAlwaysAllowed: true },
  "trading:sale:create": { roles: CASHIERS, adminAlwaysAllowed: true },
  "trading:sale:confirm": { roles: CASHIERS, adminAlwaysAllowed: true },
  "trading:sale:cancel": { roles: CASHIERS, adminAlwaysAllowed: true },

  // --- Commercial sales orders (ADR 0019) ---
  "sales:order:read": { roles: READERS, adminAlwaysAllowed: true },
  "sales:order:create": { roles: CASHIERS, adminAlwaysAllowed: true },
  "sales:order:checkout": { roles: CASHIERS, adminAlwaysAllowed: true },
  "sales:order:cancel": { roles: CASHIERS, adminAlwaysAllowed: true },
  "sales:order:trace:revoke": { roles: ["administrator"], adminAlwaysAllowed: true },

  // --- Traceability ---
  "trace:read": { roles: READERS, adminAlwaysAllowed: true },
  "trace:federation:publish": { roles: ["administrator"], adminAlwaysAllowed: true },
  "trace:passport-policy:manage": { roles: ["administrator"], adminAlwaysAllowed: true },
  "trace:qr:manage": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "trace:evidence:manage": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  // P14 customer QR incidents (≠ P12 QualityIssue / ops:quality:*)
  "trace:incident:read": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "trace:incident:manage": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "ops:quality:read": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "ops:quality:manage": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "ops:ot:ingest": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },

  // --- Catalog / Inventory ---
  "catalog:product:create": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "catalog:product:read": { roles: READERS, adminAlwaysAllowed: true },
  "catalog:product:manage": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "catalog:category:read": { roles: READERS, adminAlwaysAllowed: true },
  "catalog:category:manage": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "catalog:uom:read": { roles: READERS, adminAlwaysAllowed: true },
  "catalog:uom:manage": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "catalog:price_list:read": { roles: READERS, adminAlwaysAllowed: true },
  "catalog:price_list:manage": { roles: WAREHOUSE_MANAGERS, adminAlwaysAllowed: true },
  "catalog:batch:read": { roles: READERS, adminAlwaysAllowed: true },
  "catalog:batch:create": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "catalog:batch:quality": { roles: WAREHOUSE_OPS, adminAlwaysAllowed: true },
  "inventory:warehouse:read": { roles: READERS, adminAlwaysAllowed: true },
  "inventory:warehouse:manage": { roles: ["administrator"], adminAlwaysAllowed: true },
  "inventory:stock:read": { roles: READERS, adminAlwaysAllowed: true },
};

export interface PolicyResult {
  allowed: boolean;
  reason: string;
}

export function checkPolicy(actor: Actor, action: string): PolicyResult {
  const policy = ACTION_POLICIES[action];
  if (!policy) {
    return { allowed: false, reason: `Unknown action: ${action}` };
  }

  const actorRoles = actor.roles as NexoraRole[];

  if (policy.adminAlwaysAllowed && actorRoles.includes("administrator")) {
    return { allowed: true, reason: "administrator role" };
  }

  if (policy.roles === "*") {
    return { allowed: true, reason: "open to all authenticated actors" };
  }

  const hasRole = actorRoles.some((r) => (policy.roles as NexoraRole[]).includes(r));
  if (hasRole) {
    return { allowed: true, reason: `role ${actorRoles.join(",")} in allowed set` };
  }

  return {
    allowed: false,
    reason: `role(s) [${actorRoles.join(",")}] not in allowed set [${(policy.roles as NexoraRole[]).join(",")}] for action ${action}`,
  };
}

export class PolicyError extends Error {
  constructor(
    public readonly action: string,
    public readonly reason: string,
    public readonly httpStatus: 403 = 403,
  ) {
    super(`Policy denied for action '${action}': ${reason}`);
    this.name = "PolicyError";
  }
}

export function requirePolicy(actor: Actor, action: string): void {
  const result = checkPolicy(actor, action);
  if (!result.allowed) {
    throw new PolicyError(action, result.reason);
  }
}
