// SPDX-License-Identifier: AGPL-3.0-only
import type { NextRequest } from "next/server";
import { checkPolicy } from "@/platform/access/policy";
import { resolveUserActor } from "@/composition/system";
import { getPrismaClient } from "@/platform/persistence/prisma";
import { DomainError } from "@/platform/kernel/errors";
import { fail, mapRouteError, ok, readJson } from "@/contexts/catalog/application/http";
import {
  countDistinctOrderIncidentsForBatch,
  updateLotIncidentStatus,
} from "@/contexts/sales/application/public-invoice-trace";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Context): Promise<Response> {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  try {
    const actor = await resolveUserActor(request);
    if (!checkPolicy(actor, "trace:incident:read").allowed) return fail("POLICY_DENIED", 403, requestId);
    const { id } = await context.params;
    const row = await getPrismaClient().lotIncident.findUnique({
      where: { id },
      include: { evidences: { orderBy: { createdAt: "asc" } } },
    });
    if (!row) throw new DomainError("INCIDENT_NOT_FOUND", 404);
    const distinctOrders = await countDistinctOrderIncidentsForBatch(getPrismaClient(), row.batchId);
    return ok({
      ...row,
      affectedQuantity: row.affectedQuantity.toFixed(3),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      evidences: row.evidences.map((item) => ({
        id: item.id,
        fileType: item.fileType,
        checksumSha256: item.checksumSha256,
        createdAt: item.createdAt.toISOString(),
      })),
      distinctOrderReports: distinctOrders,
      thresholdHint: distinctOrders >= 3
        ? "Đã đạt ngưỡng ≥3 hóa đơn độc lập — cân nhắc quarantine/recall."
        : null,
    }, requestId);
  } catch (error) {
    return mapRouteError(error, requestId);
  }
}

export async function PATCH(request: NextRequest, context: Context): Promise<Response> {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  try {
    const actor = await resolveUserActor(request);
    if (!checkPolicy(actor, "trace:incident:manage").allowed) return fail("POLICY_DENIED", 403, requestId);
    const { id } = await context.params;
    const body = await readJson(request) as Record<string, unknown>;
    const status = body.status;
    if (status !== "investigating" && status !== "resolved" && status !== "rejected") {
      throw new DomainError("INCIDENT_STATUS_INVALID", 422);
    }
    const updated = await updateLotIncidentStatus(getPrismaClient(), id, {
      status,
      resolutionNote: typeof body.resolutionNote === "string" ? body.resolutionNote : undefined,
      actorSub: actor.userId,
      quarantineBatch: body.quarantineBatch === true,
      recallBatch: body.recallBatch === true,
    });
    return ok({
      id: updated.id,
      status: updated.status,
      resolutionNote: updated.resolutionNote,
    }, requestId);
  } catch (error) {
    return mapRouteError(error, requestId);
  }
}
