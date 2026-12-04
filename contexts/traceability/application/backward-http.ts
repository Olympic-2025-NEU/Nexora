// SPDX-License-Identifier: AGPL-3.0-only
import type { NextRequest } from "next/server";
import { DomainError } from "../../../platform/kernel/errors";
import { mapRouteError, ok } from "../../catalog/application/http";
import { resolveUserActor } from "../../../composition/system";
import { getPrismaClient } from "../../../platform/persistence/prisma";
import { createPrismaBackwardPort } from "../infrastructure/backward-repo";
import { backwardTrace } from "./backward";
import { loadCustodyTrail } from "./custody-trail";

function optionalInteger(value: string | null, code: string) {
  if (value === null) return undefined;
  if (!/^[1-9][0-9]*$/.test(value)) throw new DomainError(code, 422);
  return Number(value);
}

export async function traceBackwardRoute(request: NextRequest, batchId: string): Promise<Response> {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  try {
    const actor = await resolveUserActor(request);
    const query = request.nextUrl.searchParams;
    for (const key of query.keys()) {
      if (!["documentId", "depth", "limit", "cursor"].includes(key) || query.getAll(key).length !== 1)
        throw new DomainError("TRACE_QUERY_INVALID", 422);
    }
    const db = getPrismaClient();
    const result = await backwardTrace(createPrismaBackwardPort(db, actor), actor, {
      batchId, documentId: query.get("documentId") ?? undefined,
      depth: optionalInteger(query.get("depth"), "TRACE_QUERY_INVALID"),
      limit: optionalInteger(query.get("limit"), "TRACE_QUERY_INVALID"),
      cursor: query.get("cursor"),
    });
    const issuers = [...new Set([
      ...result.nodes.map((node) => node.issuerInstanceId),
      ...result.edges.flatMap((edge) => edge.missingRef ? [edge.missingRef.issuerInstanceId] : []),
    ])];
    const [organization, partners, custody] = await Promise.all([
      db.organization.findUnique({ where: { singletonSlot: 1 },
        select: { instanceId: true, name: true } }),
      db.partner.findMany({ where: { issuerInstanceId: { in: issuers } },
        select: { issuerInstanceId: true, displayName: true } }),
      loadCustodyTrail(db, batchId),
    ]);
    const participantNames = Object.fromEntries(partners.map((partner) =>
      [partner.issuerInstanceId, partner.displayName]));
    if (organization) {
      participantNames[organization.instanceId] = organization.name;
    }
    for (const hop of custody.hops) participantNames[hop.issuerInstanceId] = hop.organizationName;
    const response = ok({ ...result, participantNames,
      currentInstanceId: organization?.instanceId ?? null,
      custodyTrail: custody.hops, custodyTrailComplete: custody.complete }, requestId);
    response.headers.set("cache-control", "private, no-store");
    return response;
  } catch (error) { return mapRouteError(error, requestId); }
}
