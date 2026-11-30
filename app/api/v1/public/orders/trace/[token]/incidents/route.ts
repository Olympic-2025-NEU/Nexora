// SPDX-License-Identifier: AGPL-3.0-only
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getPrismaClient } from "@/platform/persistence/prisma";
import { DomainError } from "@/platform/kernel/errors";
import {
  submitPublicLotIncident,
  type PublicIncidentInput,
} from "@/contexts/sales/application/public-invoice-trace";

type Context = { params: Promise<{ token: string }> };
const headers = {
  "cache-control": "no-store, max-age=0",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow",
};

function parseFields(row: Record<string, unknown>): PublicIncidentInput {
  const issueType = row.issueType;
  if (typeof row.lineKey !== "string" || typeof row.affectedQuantity !== "string"
    || typeof row.description !== "string" || typeof row.reporterName !== "string"
    || typeof row.reporterContact !== "string" || typeof issueType !== "string") {
    throw new DomainError("INCIDENT_FIELDS_REQUIRED", 422);
  }
  return {
    lineKey: row.lineKey,
    issueType: issueType as PublicIncidentInput["issueType"],
    affectedQuantity: row.affectedQuantity,
    description: row.description,
    reporterName: row.reporterName,
    reporterContact: row.reporterContact,
  };
}

async function readPayload(request: NextRequest): Promise<{
  input: PublicIncidentInput;
  files: { name: string; bytes: Buffer }[];
}> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const fields: Record<string, unknown> = {};
    for (const key of ["lineKey", "issueType", "affectedQuantity", "description", "reporterName", "reporterContact"]) {
      const value = form.get(key);
      if (typeof value === "string") fields[key] = value;
    }
    const files: { name: string; bytes: Buffer }[] = [];
    for (const entry of form.getAll("evidence")) {
      if (typeof entry === "object" && entry !== null && "arrayBuffer" in entry) {
        const blob = entry as File;
        files.push({ name: blob.name || "upload.bin", bytes: Buffer.from(await blob.arrayBuffer()) });
      }
    }
    return { input: parseFields(fields), files };
  }
  const json = await request.json() as unknown;
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    throw new DomainError("INCIDENT_FIELDS_REQUIRED", 422);
  }
  return { input: parseFields(json as Record<string, unknown>), files: [] };
}

export async function POST(request: NextRequest, context: Context): Promise<NextResponse> {
  try {
    const { token } = await context.params;
    const { input, files } = await readPayload(request);
    const result = await submitPublicLotIncident(getPrismaClient(), token, input, files);
    return NextResponse.json({ data: result, requestId: crypto.randomUUID() }, { status: 201, headers });
  } catch (error) {
    if (error instanceof DomainError) {
      return NextResponse.json({ error: error.code }, { status: error.httpStatus, headers });
    }
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503, headers });
  }
}

const methodNotAllowed = () => NextResponse.json({ error: "METHOD_NOT_ALLOWED" },
  { status: 405, headers });
export async function GET() { return methodNotAllowed(); }
export async function PUT() { return methodNotAllowed(); }
export async function PATCH() { return methodNotAllowed(); }
export async function DELETE() { return methodNotAllowed(); }
