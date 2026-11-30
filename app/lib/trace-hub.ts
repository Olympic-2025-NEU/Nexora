// SPDX-License-Identifier: AGPL-3.0-only

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value.trim());
}

export type TraceDirection = "backward" | "forward";

export function parseTraceDirection(value: string | null | undefined): TraceDirection {
  return value === "forward" ? "forward" : "backward";
}

export function traceHubHref(input: {
  batchId: string;
  documentId?: string | null;
  direction?: TraceDirection;
}): string {
  const query = new URLSearchParams({ batchId: input.batchId.trim() });
  const documentId = input.documentId?.trim();
  if (documentId) query.set("documentId", documentId);
  if (input.direction === "forward") query.set("direction", "forward");
  return `/trace?${query.toString()}`;
}
