// SPDX-License-Identifier: AGPL-3.0-only
import type { NextRequest } from "next/server";
import { checkPolicy } from "@/platform/access/policy";
import { DomainError } from "@/platform/kernel/errors";
import { resolveUserActor } from "@/composition/system";
import { getPrismaClient } from "@/platform/persistence/prisma";
import { fail, isUuid, mapRouteError, ok } from "@/contexts/catalog/application/http";
import { listLotDashboard } from "../infrastructure/lot-dashboard-repo";

export async function lotDashboardRoute(request: NextRequest): Promise<Response> {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  try {
    const actor = await resolveUserActor(request);
    if (!checkPolicy(actor, "trace:read").allowed) return fail("POLICY_DENIED", 403, requestId);
    const query = request.nextUrl.searchParams;
    for (const key of query.keys()) {
      if (!["q", "supplierId", "warehouseId", "batchId", "sourceKind", "cursor", "limit"].includes(key) ||
          query.getAll(key).length !== 1) throw new DomainError("TRACE_QUERY_INVALID", 422);
    }
    const q = query.get("q")?.trim() || undefined;
    if (q && q.length > 80) throw new DomainError("TRACE_QUERY_INVALID", 422);
    const supplierId = query.get("supplierId") || undefined;
    const warehouseId = query.get("warehouseId") || undefined;
    const batchId = query.get("batchId") || undefined;
    const sourceKind = query.get("sourceKind") || undefined;
    if (sourceKind && !["local_supplier", "nexora_partner", "unknown"].includes(sourceKind)) {
      throw new DomainError("TRACE_QUERY_INVALID", 422);
    }
    const cursorId = query.get("cursor") || undefined;
    if ([supplierId, warehouseId, batchId, cursorId].some((value) => value && !isUuid(value))) {
      throw new DomainError("TRACE_QUERY_INVALID", 422);
    }
    const rawLimit = query.get("limit");
    if (rawLimit && !/^[1-9][0-9]*$/.test(rawLimit)) throw new DomainError("TRACE_QUERY_INVALID", 422);
    const limit = rawLimit ? Number(rawLimit) : 20;
    if (limit > 50) throw new DomainError("TRACE_QUERY_INVALID", 422);
    const result = await listLotDashboard(getPrismaClient(), actor,
      { q, supplierId, warehouseId, batchId,
        sourceKind: sourceKind as "local_supplier" | "nexora_partner" | "unknown" | undefined,
        cursorId, limit });
    const response = ok(result, requestId);
    response.headers.set("cache-control", "private, no-store");
    return response;
  } catch (error) { return mapRouteError(error, requestId); }
}
