// SPDX-License-Identifier: AGPL-3.0-only

/** Fixed business job-role codes (ADR 0018 amended). Multi-assign per membership. */
export type MembershipRole =
  | "administrator"
  | "warehouse_staff"
  | "warehouse_manager"
  | "cashier"
  | "auditor";

export type MembershipStatus = "invited" | "active" | "disabled";
export type OrganizationStatus = "active" | "suspended";
export type PartnerStatus = "active" | "suspended";
export type ConnectionStatus = "pending" | "active" | "rotating" | "disabled";
export type ConnectionPendingRole = "initiator" | "responder";

export type OrganizationRecord = {
  id: string;
  instanceId: string;
  code: string;
  name: string;
  timezone: string;
  status: OrganizationStatus;
  version: number;
  contactEmail: string | null;
  contactPhone: string | null;
  address: string | null;
};

export type MembershipRecord = {
  id: string;
  organizationId: string;
  keycloakSub: string;
  displayName: string;
  email: string | null;
  /** @deprecated Prefer `roles`; kept as primary denormalized role. */
  role: MembershipRole;
  roles: MembershipRole[];
  status: MembershipStatus;
  version: number;
  warehouseIds?: string[];
};

export type PartnerRecord = {
  id: string;
  issuerInstanceId: string;
  code: string;
  displayName: string;
  status: PartnerStatus;
  contactEmail: string | null;
  version: number;
  connectionStatus?: ConnectionStatus | null;
  connectionPendingRole?: ConnectionPendingRole | null;
};

export type PartnerConnectionRecord = {
  id: string;
  partnerId: string;
  endpointUrl: string;
  outboundTokenUrl: string;
  outboundClientId: string;
  outboundSecretRef: string;
  outboundAudience: string;
  inboundClientId: string;
  allowedInboundScope: string;
  status: ConnectionStatus;
  pendingRole: ConnectionPendingRole | null;
  requestedAt: Date | null;
  respondedAt: Date | null;
  version: number;
  lastVerifiedAt: Date | null;
  rotatedAt: Date | null;
};

export const MEMBERSHIP_ROLES: readonly MembershipRole[] = [
  "administrator",
  "warehouse_staff",
  "warehouse_manager",
  "cashier",
  "auditor",
] as const;

/** Priority for denormalized primary `membership.role`. */
const ROLE_PRIORITY: readonly MembershipRole[] = [
  "administrator",
  "warehouse_manager",
  "warehouse_staff",
  "cashier",
  "auditor",
];

/** Map retired ADR 0018 technical codes → business roles. */
const RETIRED_ROLE_MAP: Readonly<Record<string, MembershipRole>> = {
  catalog_manager: "warehouse_manager",
  inventory_clerk: "warehouse_staff",
  stocktake_clerk: "warehouse_staff",
  issue_approver: "warehouse_manager",
  quality_officer: "warehouse_manager",
  sales_clerk: "cashier",
};

export function isMembershipRole(value: string): value is MembershipRole {
  return (MEMBERSHIP_ROLES as readonly string[]).includes(value);
}

export function normalizeMembershipRoles(roles: readonly string[]): MembershipRole[] {
  const mapped = roles.map((role) => RETIRED_ROLE_MAP[role] ?? role);
  const unique = [...new Set(mapped.filter(isMembershipRole))];
  if (unique.length === 0) return [];
  return ROLE_PRIORITY.filter((r) => unique.includes(r));
}

export function primaryMembershipRole(roles: readonly MembershipRole[]): MembershipRole {
  const normalized = normalizeMembershipRoles(roles);
  if (normalized.length === 0) throw new Error("MEMBERSHIP_ROLES_REQUIRED");
  return normalized[0]!;
}

/** Legacy single-role / retired codes → business-role bundle (migration / invite compat). */
export function expandLegacyMembershipRole(role: string): MembershipRole[] {
  switch (role) {
    case "administrator":
      return ["administrator"];
    case "staff":
      return ["warehouse_staff"];
    case "approver":
      return ["warehouse_manager", "auditor"];
    case "viewer":
      return ["auditor"];
    default:
      return normalizeMembershipRoles([role]);
  }
}

export function rolesRequireMfa(roles: readonly MembershipRole[]): boolean {
  return roles.includes("administrator") || roles.includes("warehouse_manager");
}
