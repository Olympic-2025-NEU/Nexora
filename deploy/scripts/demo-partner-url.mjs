// SPDX-License-Identifier: AGPL-3.0-only
/** Map PUBLIC_BASE_URL to a URL the Docker worker can call (ADR 0021 local stand-in). */

/** Host-published 127.0.0.1 / localhost → host.docker.internal for in-container workers. */
export function workerReachableOrigin(publicBaseUrl) {
  const raw = String(publicBaseUrl || "").trim().replace(/\/$/, "");
  const parsed = new URL(raw);
  const host = parsed.hostname.toLowerCase();
  if (host === "127.0.0.1" || host === "localhost") {
    const port = parsed.port || (parsed.protocol === "https:" ? "443" : "80");
    return `${parsed.protocol}//host.docker.internal:${port}`;
  }
  return parsed.origin;
}

export function demoEventEndpoint(publicBaseUrl) {
  return `${workerReachableOrigin(publicBaseUrl)}/api/v1/federation/events`;
}

export function demoTokenEndpoint(publicBaseUrl) {
  return `${workerReachableOrigin(publicBaseUrl)}/realms/nexora/protocol/openid-connect/token`;
}
