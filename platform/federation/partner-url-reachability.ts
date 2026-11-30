// SPDX-License-Identifier: AGPL-3.0-only
import { existsSync } from "node:fs";

/** True when this process runs inside a container (Docker/.dockerenv). */
export function runningInContainer(): boolean {
  try {
    return existsSync("/.dockerenv");
  } catch {
    return false;
  }
}

/**
 * Origin a *peer container* should use to call us back.
 * Loopback PUBLIC_BASE_URL → host.docker.internal (ADR 0021 local stand-in).
 */
export function peerReachableOrigin(publicBaseUrl: string): string {
  const parsed = new URL(String(publicBaseUrl || "").trim().replace(/\/$/, ""));
  const host = parsed.hostname.toLowerCase();
  if (host === "127.0.0.1" || host === "localhost") {
    const port = parsed.port || (parsed.protocol === "https:" ? "443" : "80");
    return `${parsed.protocol}//host.docker.internal:${port}`;
  }
  return parsed.origin;
}

/**
 * Rewrite partner URL for *this* process to fetch.
 * Host Next often cannot reach host.docker.internal published ports; use 127.0.0.1.
 */
export function callerReachableUrl(url: string): string {
  if (runningInContainer()) return url;
  const parsed = new URL(url);
  if (parsed.hostname.toLowerCase() === "host.docker.internal") {
    parsed.hostname = "127.0.0.1";
  }
  return parsed.toString();
}
