// SPDX-License-Identifier: AGPL-3.0-only
/**
 * POST /api/v1/partners/{id}/connection/accept
 * Local admin accepts inbound pending link, sets active, notifies initiator via M2M.
 */
import type { NextRequest } from "next/server";
import { checkPolicy } from "@/platform/access/policy";
import { getPrismaClient } from "@/platform/persistence/prisma";
import { createSystemRepos } from "@/contexts/system/infrastructure/prisma-repos";
import { fail, mapRouteError, ok, projectConnectionView } from "@/contexts/system/application/http";
import { resolveUserActor } from "@/composition/system";
import { DomainError } from "@/platform/kernel/errors";
import { processReachableUrl } from "@/platform/federation/partner-url-reachability";
import { validatePartnerUrl } from "@/platform/security/ssrf";
import { resolveFederationSecret } from "@/workers/federation-outbound";

type Params = { params: Promise<{ id: string }> };

function acceptCallbackUrl(endpointUrl: string): string {
  return `${new URL(processReachableUrl(endpointUrl)).origin}/api/v1/federation/link-requests/accept`;
}

export async function POST(request: NextRequest, context: Params): Promise<Response> {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const { id } = await context.params;
  try {
    const actor = await resolveUserActor(request);
    const { allowed } = checkPolicy(actor, "admin:partner:connection:manage");
    if (!allowed) return fail("POLICY_DENIED", 403, requestId);

    const body = (await request.json().catch(() => ({}))) as {
      decision?: string;
      outboundSecretRef?: string;
    };
    const decision = body.decision === "reject" ? "reject" : "accept";

    const db = getPrismaClient();
    const repos = createSystemRepos(db);
    const partner = await repos.findPartnerById(id);
    if (!partner) return fail("PARTNER_NOT_FOUND", 404, requestId);
    const conn = await repos.findConnectionByPartnerId(id);
    if (!conn) return fail("CONNECTION_NOT_FOUND", 404, requestId);
    if (conn.status !== "pending" && !(conn.status === "active" && decision === "accept")) {
      throw new DomainError("CONNECTION_NOT_PENDING", 409);
    }

    if (decision === "accept") {
      const secretRef = body.outboundSecretRef?.trim() || conn.outboundSecretRef;
      if (!secretRef || secretRef.startsWith("pending:")) {
        throw new DomainError("OUTBOUNDSECRETREF_REQUIRED", 422);
      }
      validatePartnerUrl(conn.endpointUrl);
      validatePartnerUrl(conn.outboundTokenUrl);

      // Resolve secret + notify initiator *before* local active (avoid A pending / B active).
      let secret: string;
      try {
        secret = await resolveFederationSecret(secretRef);
      } catch {
        throw new DomainError("OUTBOUND_SECRET_UNAVAILABLE", 422);
      }
      const form = new URLSearchParams({
        grant_type: "client_credentials",
        client_id: conn.outboundClientId,
        client_secret: secret,
        scope: "federation:write",
        audience: conn.outboundAudience,
      });
      const tokenRes = await fetch(processReachableUrl(conn.outboundTokenUrl), {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: form,
        signal: AbortSignal.timeout(8_000),
        redirect: "error",
      });
      if (!tokenRes.ok) throw new DomainError("LINK_TOKEN_FAILED", 502);
      const tokenBody = (await tokenRes.json()) as { access_token?: string; token_type?: string };
      if (typeof tokenBody.access_token !== "string" || tokenBody.token_type !== "Bearer") {
        throw new DomainError("LINK_TOKEN_INVALID", 502);
      }

      const org = await db.organization.findUniqueOrThrow({ where: { singletonSlot: 1 } });
      const remoteRes = await fetch(acceptCallbackUrl(conn.endpointUrl), {
        method: "POST",
        headers: {
          authorization: `Bearer ${tokenBody.access_token}`,
          "content-type": "application/json",
          "x-request-id": requestId,
        },
        body: JSON.stringify({
          decision: "accept",
          responderInstanceId: org.instanceId,
        }),
        signal: AbortSignal.timeout(12_000),
        redirect: "error",
      });
      if (!remoteRes.ok) {
        const errBody = (await remoteRes.json().catch(() => null)) as { error?: string } | null;
        throw new DomainError(errBody?.error ?? "LINK_ACCEPT_CALLBACK_FAILED", 502);
      }

      const now = new Date();
      const activated = await repos.upsertConnection({
        ...conn,
        outboundSecretRef: secretRef,
        status: "active",
        pendingRole: null,
        respondedAt: now,
        rotatedAt: now,
      });

      return ok(
        { status: "active", connection: projectConnectionView(activated) },
        requestId,
      );
    }

    const now = new Date();
    const disabled = await repos.upsertConnection({
      ...conn,
      status: "disabled",
      pendingRole: null,
      respondedAt: now,
      rotatedAt: now,
    });

    // Best-effort reject callback if secrets already configured.
    if (conn.outboundSecretRef && !conn.outboundSecretRef.startsWith("pending:")) {
      try {
        const secret = await resolveFederationSecret(conn.outboundSecretRef);
        const form = new URLSearchParams({
          grant_type: "client_credentials",
          client_id: conn.outboundClientId,
          client_secret: secret,
          scope: "federation:write",
          audience: conn.outboundAudience,
        });
        const tokenRes = await fetch(processReachableUrl(conn.outboundTokenUrl), {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: form,
          signal: AbortSignal.timeout(8_000),
          redirect: "error",
        });
        if (tokenRes.ok) {
          const tokenBody = (await tokenRes.json()) as { access_token?: string; token_type?: string };
          if (tokenBody.access_token && tokenBody.token_type === "Bearer") {
            await fetch(acceptCallbackUrl(conn.endpointUrl), {
              method: "POST",
              headers: {
                authorization: `Bearer ${tokenBody.access_token}`,
                "content-type": "application/json",
                "x-request-id": requestId,
              },
              body: JSON.stringify({ decision: "reject" }),
              signal: AbortSignal.timeout(8_000),
              redirect: "error",
            });
          }
        }
      } catch {
        // local reject still stands
      }
    }

    return ok({ status: "disabled", connection: projectConnectionView(disabled) }, requestId);
  } catch (err) {
    return mapRouteError(err, requestId);
  }
}
