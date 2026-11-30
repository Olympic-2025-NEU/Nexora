// SPDX-License-Identifier: AGPL-3.0-only
import type { PrismaClient, Prisma } from "@prisma/client";
import type {
  ConnectionPendingRole,
  ConnectionStatus,
  MembershipRecord,
  MembershipRole,
  MembershipStatus,
  OrganizationRecord,
  OrganizationStatus,
  PartnerConnectionRecord,
  PartnerRecord,
  PartnerStatus,
} from "../domain/types";
import {
  normalizeMembershipRoles,
  primaryMembershipRole,
} from "../domain/types";

type Db = PrismaClient | Prisma.TransactionClient;

function mapConnection(row: {
  id: string;
  partnerId: string;
  endpointUrl: string;
  outboundTokenUrl: string;
  outboundClientId: string;
  outboundSecretRef: string;
  outboundAudience: string;
  inboundClientId: string;
  allowedInboundScope: string;
  status: string;
  pendingRole: string | null;
  requestedAt: Date | null;
  respondedAt: Date | null;
  version: number;
  lastVerifiedAt: Date | null;
  rotatedAt: Date | null;
}): PartnerConnectionRecord {
  return {
    id: row.id,
    partnerId: row.partnerId,
    endpointUrl: row.endpointUrl,
    outboundTokenUrl: row.outboundTokenUrl,
    outboundClientId: row.outboundClientId,
    outboundSecretRef: row.outboundSecretRef,
    outboundAudience: row.outboundAudience,
    inboundClientId: row.inboundClientId,
    allowedInboundScope: row.allowedInboundScope,
    status: row.status as ConnectionStatus,
    pendingRole: (row.pendingRole as ConnectionPendingRole | null) ?? null,
    requestedAt: row.requestedAt,
    respondedAt: row.respondedAt,
    version: row.version,
    lastVerifiedAt: row.lastVerifiedAt,
    rotatedAt: row.rotatedAt,
  };
}

function mapOrg(row: {
  id: string;
  instanceId: string;
  code: string;
  name: string;
  timezone: string;
  status: string;
  version: number;
  contactEmail: string | null;
  contactPhone: string | null;
  address: string | null;
}): OrganizationRecord {
  return {
    id: row.id,
    instanceId: row.instanceId,
    code: row.code,
    name: row.name,
    timezone: row.timezone,
    status: row.status as OrganizationStatus,
    version: row.version,
    contactEmail: row.contactEmail,
    contactPhone: row.contactPhone,
    address: row.address,
  };
}

function mapMember(row: {
  id: string;
  organizationId: string;
  keycloakSub: string;
  displayName: string;
  email: string | null;
  role: string;
  status: string;
  version: number;
  warehouses?: { warehouseId: string }[];
  roles?: { role: string }[];
}): MembershipRecord {
  const roles =
    row.roles && row.roles.length > 0
      ? normalizeMembershipRoles(row.roles.map((r) => r.role))
      : normalizeMembershipRoles([row.role]);
  return {
    id: row.id,
    organizationId: row.organizationId,
    keycloakSub: row.keycloakSub,
    displayName: row.displayName,
    email: row.email,
    role: (roles[0] ?? row.role) as MembershipRole,
    roles,
    status: row.status as MembershipStatus,
    version: row.version,
    warehouseIds: (row.warehouses ?? []).map((w) => w.warehouseId),
  };
}

const membershipInclude = {
  warehouses: { select: { warehouseId: true } },
  roles: { select: { role: true } },
} as const;

async function replaceMembershipRoles(
  db: Db,
  membershipId: string,
  roles: MembershipRole[],
): Promise<MembershipRole[]> {
  const normalized = normalizeMembershipRoles(roles);
  if (normalized.length === 0) throw new Error("MEMBERSHIP_ROLES_REQUIRED");
  await db.membershipRoleRow.deleteMany({ where: { membershipId } });
  await db.membershipRoleRow.createMany({
    data: normalized.map((role) => ({ membershipId, role })),
  });
  return normalized;
}

export function createSystemRepos(db: Db) {
  return {
    async getOrganization(): Promise<OrganizationRecord | null> {
      const row = await db.organization.findUnique({ where: { singletonSlot: 1 } });
      return row ? mapOrg(row) : null;
    },

    async updateOrganization(input: {
      expectedVersion: number;
      name?: string;
      contactEmail?: string | null;
      contactPhone?: string | null;
      address?: string | null;
      timezone?: string;
    }): Promise<OrganizationRecord | null> {
      const current = await db.organization.findUnique({ where: { singletonSlot: 1 } });
      if (!current) return null;
      if (current.version !== input.expectedVersion) return null;
      const updated = await db.organization.updateMany({
        where: { id: current.id, version: input.expectedVersion },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.contactEmail !== undefined ? { contactEmail: input.contactEmail } : {}),
          ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone } : {}),
          ...(input.address !== undefined ? { address: input.address } : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
          version: { increment: 1 },
          updatedAt: new Date(),
        },
      });
      if (updated.count !== 1) return null;
      const row = await db.organization.findUniqueOrThrow({ where: { id: current.id } });
      return mapOrg(row);
    },

    async listMemberships(filters?: {
      role?: MembershipRole;
      status?: MembershipStatus;
    }): Promise<MembershipRecord[]> {
      const rows = await db.membership.findMany({
        where: {
          ...(filters?.role
            ? { roles: { some: { role: filters.role } } }
            : {}),
          ...(filters?.status ? { status: filters.status } : {}),
        },
        include: membershipInclude,
        orderBy: { createdAt: "asc" },
      });
      return rows.map(mapMember);
    },

    async findMembershipById(id: string): Promise<MembershipRecord | null> {
      const row = await db.membership.findUnique({
        where: { id },
        include: membershipInclude,
      });
      return row ? mapMember(row) : null;
    },

    async findMembershipBySub(sub: string): Promise<MembershipRecord | null> {
      const row = await db.membership.findUnique({
        where: { keycloakSub: sub },
        include: membershipInclude,
      });
      return row ? mapMember(row) : null;
    },

    async countActiveAdministrators(): Promise<number> {
      return db.membership.count({
        where: {
          status: "active",
          roles: { some: { role: "administrator" } },
        },
      });
    },

    async createMembership(input: {
      id: string;
      organizationId: string;
      keycloakSub: string;
      displayName: string;
      email?: string | null;
      roles: MembershipRole[];
      status: MembershipStatus;
    }): Promise<MembershipRecord> {
      const roles = normalizeMembershipRoles(input.roles);
      const primary = primaryMembershipRole(roles);
      await db.membership.create({
        data: {
          id: input.id,
          organizationId: input.organizationId,
          keycloakSub: input.keycloakSub,
          displayName: input.displayName,
          email: input.email ?? null,
          role: primary,
          status: input.status,
          lastSyncedAt: new Date(),
        },
      });
      await replaceMembershipRoles(db, input.id, roles);
      const row = await db.membership.findUniqueOrThrow({
        where: { id: input.id },
        include: membershipInclude,
      });
      return mapMember(row);
    },

    async updateMembership(
      id: string,
      expectedVersion: number,
      patch: {
        roles?: MembershipRole[];
        status?: MembershipStatus;
        displayName?: string;
        email?: string | null;
      },
    ): Promise<MembershipRecord | null> {
      const current = await db.membership.findUnique({ where: { id } });
      if (!current || current.version !== expectedVersion) return null;
      const nextRoles =
        patch.roles !== undefined ? normalizeMembershipRoles(patch.roles) : null;
      if (patch.roles !== undefined && (!nextRoles || nextRoles.length === 0)) {
        throw new Error("MEMBERSHIP_ROLES_REQUIRED");
      }
      const updated = await db.membership.updateMany({
        where: { id, version: expectedVersion },
        data: {
          ...(nextRoles ? { role: primaryMembershipRole(nextRoles) } : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          ...(patch.displayName !== undefined ? { displayName: patch.displayName } : {}),
          ...(patch.email !== undefined ? { email: patch.email } : {}),
          version: { increment: 1 },
          updatedAt: new Date(),
          lastSyncedAt: new Date(),
        },
      });
      if (updated.count !== 1) return null;
      if (nextRoles) await replaceMembershipRoles(db, id, nextRoles);
      const row = await db.membership.findUniqueOrThrow({
        where: { id },
        include: membershipInclude,
      });
      return mapMember(row);
    },

    async listPartners(): Promise<PartnerRecord[]> {
      const rows = await db.partner.findMany({
        include: { connection: { select: { status: true, pendingRole: true } } },
        orderBy: { code: "asc" },
      });
      return rows.map((row) => ({
        id: row.id,
        issuerInstanceId: row.issuerInstanceId,
        code: row.code,
        displayName: row.displayName,
        status: row.status as PartnerStatus,
        contactEmail: row.contactEmail,
        version: row.version,
        connectionStatus: (row.connection?.status as ConnectionStatus | undefined) ?? null,
        connectionPendingRole:
          (row.connection?.pendingRole as ConnectionPendingRole | null | undefined) ?? null,
      }));
    },

    async findPartnerById(id: string): Promise<PartnerRecord | null> {
      const row = await db.partner.findUnique({
        where: { id },
        include: { connection: { select: { status: true, pendingRole: true } } },
      });
      if (!row) return null;
      return {
        id: row.id,
        issuerInstanceId: row.issuerInstanceId,
        code: row.code,
        displayName: row.displayName,
        status: row.status as PartnerStatus,
        contactEmail: row.contactEmail,
        version: row.version,
        connectionStatus: (row.connection?.status as ConnectionStatus | undefined) ?? null,
        connectionPendingRole:
          (row.connection?.pendingRole as ConnectionPendingRole | null | undefined) ?? null,
      };
    },

    async findPartnerByIssuer(issuerInstanceId: string): Promise<PartnerRecord | null> {
      const row = await db.partner.findUnique({
        where: { issuerInstanceId },
        include: { connection: { select: { status: true, pendingRole: true } } },
      });
      if (!row) return null;
      return {
        id: row.id,
        issuerInstanceId: row.issuerInstanceId,
        code: row.code,
        displayName: row.displayName,
        status: row.status as PartnerStatus,
        contactEmail: row.contactEmail,
        version: row.version,
        connectionStatus: (row.connection?.status as ConnectionStatus | undefined) ?? null,
        connectionPendingRole:
          (row.connection?.pendingRole as ConnectionPendingRole | null | undefined) ?? null,
      };
    },

    async createPartner(input: {
      id: string;
      issuerInstanceId: string;
      code: string;
      displayName: string;
      contactEmail?: string | null;
      createdBySub: string;
    }): Promise<PartnerRecord> {
      const row = await db.partner.create({
        data: {
          id: input.id,
          issuerInstanceId: input.issuerInstanceId,
          code: input.code,
          displayName: input.displayName,
          contactEmail: input.contactEmail ?? null,
          createdBySub: input.createdBySub,
          status: "active",
        },
      });
      return {
        id: row.id,
        issuerInstanceId: row.issuerInstanceId,
        code: row.code,
        displayName: row.displayName,
        status: row.status as PartnerStatus,
        contactEmail: row.contactEmail,
        version: row.version,
        connectionStatus: null,
      };
    },

    async updatePartner(
      id: string,
      expectedVersion: number,
      patch: {
        displayName?: string;
        status?: PartnerStatus;
        contactEmail?: string | null;
      },
    ): Promise<PartnerRecord | null> {
      const current = await db.partner.findUnique({ where: { id } });
      if (!current || current.version !== expectedVersion) return null;
      const updated = await db.partner.updateMany({
        where: { id, version: expectedVersion },
        data: {
          ...(patch.displayName !== undefined ? { displayName: patch.displayName } : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          ...(patch.contactEmail !== undefined ? { contactEmail: patch.contactEmail } : {}),
          version: { increment: 1 },
          updatedAt: new Date(),
        },
      });
      if (updated.count !== 1) return null;
      const row = await db.partner.findUniqueOrThrow({
        where: { id },
        include: { connection: { select: { status: true, pendingRole: true } } },
      });
      return {
        id: row.id,
        issuerInstanceId: row.issuerInstanceId,
        code: row.code,
        displayName: row.displayName,
        status: row.status as PartnerStatus,
        contactEmail: row.contactEmail,
        version: row.version,
        connectionStatus: (row.connection?.status as ConnectionStatus | undefined) ?? null,
        connectionPendingRole:
          (row.connection?.pendingRole as ConnectionPendingRole | null | undefined) ?? null,
      };
    },

    async findConnectionByPartnerId(partnerId: string): Promise<PartnerConnectionRecord | null> {
      const row = await db.partnerConnection.findUnique({ where: { partnerId } });
      if (!row) return null;
      return mapConnection(row);
    },

    async upsertConnection(input: {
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
      pendingRole?: ConnectionPendingRole | null;
      requestedAt?: Date | null;
      respondedAt?: Date | null;
      rotatedAt?: Date | null;
    }): Promise<PartnerConnectionRecord> {
      const existing = await db.partnerConnection.findUnique({ where: { partnerId: input.partnerId } });
      const row = existing
        ? await db.partnerConnection.update({
            where: { partnerId: input.partnerId },
            data: {
              endpointUrl: input.endpointUrl,
              outboundTokenUrl: input.outboundTokenUrl,
              outboundClientId: input.outboundClientId,
              outboundSecretRef: input.outboundSecretRef,
              outboundAudience: input.outboundAudience,
              inboundClientId: input.inboundClientId,
              allowedInboundScope: input.allowedInboundScope,
              status: input.status,
              pendingRole: input.pendingRole === undefined ? existing.pendingRole : input.pendingRole,
              requestedAt:
                input.requestedAt === undefined ? existing.requestedAt : input.requestedAt,
              respondedAt:
                input.respondedAt === undefined ? existing.respondedAt : input.respondedAt,
              rotatedAt: input.rotatedAt ?? new Date(),
              version: { increment: 1 },
              updatedAt: new Date(),
            },
          })
        : await db.partnerConnection.create({
            data: {
              id: input.id,
              partnerId: input.partnerId,
              endpointUrl: input.endpointUrl,
              outboundTokenUrl: input.outboundTokenUrl,
              outboundClientId: input.outboundClientId,
              outboundSecretRef: input.outboundSecretRef,
              outboundAudience: input.outboundAudience,
              inboundClientId: input.inboundClientId,
              allowedInboundScope: input.allowedInboundScope,
              status: input.status,
              pendingRole: input.pendingRole ?? null,
              requestedAt: input.requestedAt ?? null,
              respondedAt: input.respondedAt ?? null,
              rotatedAt: input.rotatedAt ?? null,
            },
          });
      return mapConnection(row);
    },

    async findConnectionByInboundClientId(clientId: string) {
      const conn = await db.partnerConnection.findUnique({
        where: { inboundClientId: clientId },
        include: { partner: { select: { id: true, code: true, status: true, issuerInstanceId: true } } },
      });
      if (!conn) return null;
      return {
        id: conn.id,
        partnerId: conn.partnerId,
        partnerCode: conn.partner.code,
        issuerInstanceId: conn.partner.issuerInstanceId,
        partnerStatus: conn.partner.status as PartnerStatus,
        inboundClientId: conn.inboundClientId,
        allowedInboundScope: conn.allowedInboundScope,
        status: conn.status as ConnectionStatus,
      };
    },
  };
}

export type SystemRepos = ReturnType<typeof createSystemRepos>;
