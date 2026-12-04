// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PrismaClient } from "@prisma/client";
import {
  acknowledgeQualityIssue,
  resolveQualityIssue,
  upsertQualityIssue,
} from "./quality-issues";

type IssueRow = {
  id: string;
  ruleId: string;
  sourceType: string;
  sourceId: string;
  state: string;
  severity: string;
  sourceEventIds: string[];
  detail: Record<string, unknown>;
  policyVersion: string;
  firstDetectedAt: Date;
  lastDetectedAt: Date;
  updatedAt: Date;
  version: number;
  resolvedAt: Date | null;
  resolvedBySub: string | null;
};

type AuditRow = {
  id: string;
  actorSub: string;
  action: string;
  targetType: string;
  targetId: string;
  outcome: string;
  requestId: string;
  beforeSummary: unknown;
  afterSummary: unknown;
};

function fakePrisma() {
  const issues = new Map<string, IssueRow>();
  const audits: AuditRow[] = [];
  const compositeKey = (ruleId: string, sourceType: string, sourceId: string) =>
    `${ruleId}|${sourceType}|${sourceId}`;

  const db = {
    qualityIssue: {
      async findUnique(args: {
        where: { id?: string; ruleId_sourceType_sourceId?: {
          ruleId: string; sourceType: string; sourceId: string;
        } };
      }) {
        if (args.where.id) return issues.get(args.where.id) ?? null;
        const key = args.where.ruleId_sourceType_sourceId;
        if (!key) return null;
        for (const row of issues.values()) {
          if (row.ruleId === key.ruleId && row.sourceType === key.sourceType &&
              row.sourceId === key.sourceId) return row;
        }
        return null;
      },
      async create(args: { data: Omit<IssueRow, "updatedAt" | "version" | "resolvedAt" | "resolvedBySub"> & {
        updatedAt?: Date; version?: number; resolvedAt?: Date | null; resolvedBySub?: string | null;
      } }) {
        const row: IssueRow = {
          ...args.data,
          updatedAt: args.data.updatedAt ?? new Date(),
          version: args.data.version ?? 1,
          resolvedAt: args.data.resolvedAt ?? null,
          resolvedBySub: args.data.resolvedBySub ?? null,
          detail: args.data.detail as Record<string, unknown>,
        };
        issues.set(row.id, row);
        return { ...row };
      },
      async update(args: {
        where: { id: string };
        data: {
          lastDetectedAt?: Date;
          updatedAt?: Date;
          version?: { increment: number };
          detail?: unknown;
          sourceEventIds?: string[];
          state?: string;
          resolvedAt?: Date | null;
          resolvedBySub?: string | null;
        };
      }) {
        const current = issues.get(args.where.id);
        if (!current) throw new Error(`missing issue ${args.where.id}`);
        const next: IssueRow = {
          ...current,
          lastDetectedAt: args.data.lastDetectedAt ?? current.lastDetectedAt,
          updatedAt: args.data.updatedAt ?? current.updatedAt,
          version: args.data.version?.increment
            ? current.version + args.data.version.increment
            : current.version,
          detail: (args.data.detail as Record<string, unknown> | undefined) ?? current.detail,
          sourceEventIds: args.data.sourceEventIds ?? current.sourceEventIds,
          state: args.data.state ?? current.state,
          resolvedAt: args.data.resolvedAt === undefined ? current.resolvedAt : args.data.resolvedAt,
          resolvedBySub: args.data.resolvedBySub === undefined
            ? current.resolvedBySub : args.data.resolvedBySub,
        };
        issues.set(next.id, next);
        return { ...next };
      },
    },
    auditLog: {
      async create(args: { data: AuditRow }) {
        audits.push(args.data);
        return args.data;
      },
    },
  };

  return {
    db: db as unknown as PrismaClient,
    issues,
    audits,
    key: compositeKey,
  };
}

const sourceId = "lot-source-1";

test("TC-C1 upsertQualityIssue creates open warning lot issue", async () => {
  const sample = fakePrisma();
  const row = await upsertQualityIssue(sample.db, {
    ruleId: "missing_source",
    sourceId,
    reason: "trace_link.missing_ref unresolved >5m",
    sourceEventIds: ["event-1"],
  });
  assert.equal(row.state, "open");
  assert.equal(row.severity, "warning");
  assert.equal(row.sourceType, "lot");
  assert.equal(row.version, 1);
  assert.equal(row.ruleId, "missing_source");
  assert.deepEqual(row.sourceEventIds, ["event-1"]);
});

test("TC-C2 second upsert on open updates detail and increments version", async () => {
  const sample = fakePrisma();
  const first = await upsertQualityIssue(sample.db, {
    ruleId: "missing_source", sourceId, reason: "first",
  });
  const second = await upsertQualityIssue(sample.db, {
    ruleId: "missing_source", sourceId, reason: "second-pass",
  });
  assert.equal(second.id, first.id);
  assert.equal(second.state, "open");
  assert.equal(second.version, 2);
  assert.equal((second.detail as { reason: string }).reason, "second-pass");
  assert.ok(second.lastDetectedAt >= first.lastDetectedAt);
});

test("TC-C3 acknowledge requires reason and matching open version", async () => {
  const sample = fakePrisma();
  const created = await upsertQualityIssue(sample.db, {
    ruleId: "missing_source", sourceId, reason: "open",
  });
  await assert.rejects(
    acknowledgeQualityIssue(sample.db, created.id, created.version, "   ", "staff-1"),
    { code: "QUALITY_REASON_REQUIRED", httpStatus: 422 },
  );
  await assert.rejects(
    acknowledgeQualityIssue(sample.db, created.id, created.version + 1, "ack", "staff-1"),
    { code: "VERSION_CONFLICT", httpStatus: 409 },
  );
  const acked = await acknowledgeQualityIssue(
    sample.db, created.id, created.version, "reviewed", "staff-1", "req-ack",
  );
  assert.equal(acked.state, "acknowledged");
  assert.equal(acked.version, created.version + 1);
  assert.equal(sample.audits.length, 1);
  assert.equal(sample.audits[0]?.action, "quality.issue.acknowledge");
  assert.equal(sample.audits[0]?.targetId, created.id);
});

test("TC-C4 resolve then upsert reopens and clears resolvedAt", async () => {
  const sample = fakePrisma();
  const created = await upsertQualityIssue(sample.db, {
    ruleId: "missing_source", sourceId, reason: "open",
  });
  const resolved = await resolveQualityIssue(
    sample.db, created.id, created.version, "fixed upstream", "staff-1", "req-resolve",
  );
  assert.equal(resolved.state, "resolved");
  assert.ok(resolved.resolvedAt);
  assert.equal(resolved.resolvedBySub, "staff-1");
  assert.equal(sample.audits.at(-1)?.action, "quality.issue.resolve");

  const reopened = await upsertQualityIssue(sample.db, {
    ruleId: "missing_source", sourceId, reason: "reappeared",
  });
  assert.equal(reopened.id, created.id);
  assert.equal(reopened.state, "open");
  assert.equal(reopened.resolvedAt, null);
  assert.equal(reopened.resolvedBySub, null);
  assert.equal((reopened.detail as { reason: string }).reason, "reappeared");
});
