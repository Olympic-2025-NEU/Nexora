// SPDX-License-Identifier: AGPL-3.0-only
import type { NextRequest } from "next/server";
import { checkPolicy } from "@/platform/access/policy";
import { resolveUserActor } from "@/composition/system";
import { getPrismaClient } from "@/platform/persistence/prisma";
import { fail, mapRouteError, ok } from "@/contexts/catalog/application/http";
import { listLotIncidents } from "@/contexts/sales/application/public-invoice-trace";

export async function GET(request: NextRequest): Promise<Response> {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  try {
    const actor = await resolveUserActor(request);
    if (!checkPolicy(actor, "trace:incident:read").allowed) return fail("POLICY_DENIED", 403, requestId);
    const params = request.nextUrl.searchParams;
    const rows = await listLotIncidents(getPrismaClient(), {
      status: params.get("status") ?? undefined,
      batchId: params.get("batchId") ?? undefined,
      limit: Number(params.get("limit") ?? "50") || 50,
    });
    return ok(rows.map((row) => ({
      id: row.id,
      incidentCode: row.incidentCode,
      batchId: row.batchId,
      orderId: row.orderId,
      invoiceItemId: row.invoiceItemId,
      issueType: row.issueType,
      affectedQuantity: row.affectedQuantity.toFixed(3),
      status: row.status,
      reporterName: row.reporterName,
      createdAt: row.createdAt.toISOString(),
    })), requestId);
  } catch (error) {
    return mapRouteError(error, requestId);
  }
}
