// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import type { PrismaClient } from "@prisma/client";
import {
  getPublicInvoiceTrace,
  submitPublicLotIncident,
} from "./public-invoice-trace";

const sha = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

function fakeDb(options: {
  tokenStatus?: string;
  qualityStatus?: string;
  priorIncidents?: number;
  openIncidentStatus?: "submitted" | "investigating" | "resolved" | "rejected";
} = {}) {
  const tokenId = randomUUID();
  const orderId = randomUUID();
  const itemId = randomUUID();
  const batchId = randomUUID();
  const raw = "a".repeat(43);
  const incidents: Record<string, unknown>[] = [];
  for (let i = 0; i < (options.priorIncidents ?? 0); i++) {
    incidents.push({ id: randomUUID() });
  }
  if (options.openIncidentStatus) {
    incidents.push({
      id: randomUUID(),
      invoiceItemId: itemId,
      incidentCode: "INC-2026-0099",
      status: options.openIncidentStatus,
      updatedAt: new Date("2026-12-05T09:00:00.000Z"),
    });
  }
  const db = {
    orderTraceToken: {
      async findUnique() {
        if (options.tokenStatus === "missing") return null;
        return {
          id: tokenId,
          orderId,
          status: options.tokenStatus ?? "active",
          snapshotJson: {
            orderNumber: "SO-2026-0001",
            soldAt: "2026-11-30T00:00:00.000Z",
            orgDisplayName: "Demo Co",
            lines: [{
              invoiceItemId: itemId,
              productName: "Gạo",
              quantity: "2.000",
              uomName: "CAI",
              batchPublicCode: "LOT-1",
              originSummary: "nexora-a/LOT-1",
              expiresOn: "2027-01-01",
            }],
          },
        };
      },
    },
    salesOrderLineLot: {
      async findMany() {
        return [{ id: itemId, batchId, quantity: "2.000" }];
      },
    },
    batch: {
      async findMany() {
        return [{ id: batchId, qualityStatus: options.qualityStatus ?? "available",
          originIssuerInstanceId: "nexora-a", inboundSourceKey: null,
          passportProjection: null }];
      },
      async findUnique() {
        return { id: batchId, qualityStatus: options.qualityStatus ?? "available" };
      },
      async update() {
        return {};
      },
    },
    passportPolicy: { async findMany() { return []; } },
    organization: { async findUnique() { return { instanceId: "nexora-a", name: "Demo Co" }; } },
    identityMapping: { async findMany() { return []; } },
    lotIncident: {
      async count() {
        return incidents.length;
      },
      async create({ data }: { data: Record<string, unknown> }) {
        incidents.push(data);
        return data;
      },
      async findMany() {
        return incidents.filter((row) => row.invoiceItemId);
      },
    },
    lotIncidentEvidence: {
      async createMany() {
        return { count: 0 };
      },
    },
    lotStatusAudit: { async create() { return {}; } },
  };
  return { db: db as unknown as PrismaClient, raw, itemId, batchId, tokenHash: sha(raw) };
}

test("public invoice trace redacts order number and maps safety status", async () => {
  const sample = fakeDb({ qualityStatus: "recalled" });
  const view = await getPublicInvoiceTrace(sample.db, sample.raw);
  assert.ok(view);
  assert.equal(view!.enterprise.displayName, "Demo Co");
  assert.match(view!.order.publicRef, /…/);
  assert.equal(view!.lines[0]?.safetyStatus, "recalled");
  assert.equal(view!.lines[0]?.productName, "Gạo");
  assert.equal(view!.lines[0]?.report, null);
  assert.equal(JSON.stringify(view).includes("SO-2026-0001"), false);
});

test("public invoice trace exposes customer report status for the token line", async () => {
  const sample = fakeDb({ openIncidentStatus: "investigating" });
  const view = await getPublicInvoiceTrace(sample.db, sample.raw);
  assert.ok(view);
  assert.deepEqual(view!.lines[0]?.report, {
    code: "INC-2026-0099",
    status: "investigating",
    updatedAt: "2026-12-05T09:00:00.000Z",
  });
});

test("public invoice trace returns null for revoked or short token", async () => {
  const revoked = fakeDb({ tokenStatus: "revoked" });
  assert.equal(await getPublicInvoiceTrace(revoked.db, revoked.raw), null);
  assert.equal(await getPublicInvoiceTrace(revoked.db, "short"), null);
});

test("incident submit rejects qty above purchased and enforces cap", async () => {
  const sample = fakeDb();
  await assert.rejects(
    submitPublicLotIncident(sample.db, sample.raw, {
      lineKey: sample.itemId,
      issueType: "damaged",
      affectedQuantity: "3.000",
      description: "hỏng",
      reporterName: "A",
      reporterContact: "a@example.com",
    }),
    { code: "INCIDENT_QUANTITY_INVALID" },
  );

  const capped = fakeDb({ priorIncidents: 3 });
  await assert.rejects(
    submitPublicLotIncident(capped.db, capped.raw, {
      lineKey: capped.itemId,
      issueType: "damaged",
      affectedQuantity: "1.000",
      description: "hỏng",
      reporterName: "A",
      reporterContact: "a@example.com",
    }),
    { code: "INCIDENT_SUBMIT_LIMIT" },
  );
});

test("incident submit succeeds within qty bound", async () => {
  const sample = fakeDb();
  const result = await submitPublicLotIncident(sample.db, sample.raw, {
    lineKey: sample.itemId,
    issueType: "packaging_quantity",
    affectedQuantity: "1.000",
    description: "thiếu hàng",
    reporterName: "B",
    reporterContact: "0900000000",
  });
  assert.match(result.incidentCode, /^INC-\d{4}-\d{4}$/);
  assert.equal(result.status, "submitted");
});
