// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { PageHeader } from "@/app/components/ui/page-header";
import { adminApi } from "@/app/lib/admin-api";
import { useT } from "@/app/i18n/LocaleProvider";
import { toastError, toastSuccess } from "@/app/lib/toast";
import { useRefreshOnFocus } from "@/app/lib/use-refresh-on-focus";

type ApprovalLineSummary = {
  lineNo: number;
  warehouseName: string;
  productName: string | null;
  variantSku: string | null;
  batchLocalCode: string;
  quantity: string;
  uomName: string;
};

type Task = {
  approvalRequestId: string;
  documentId: string;
  documentNumber: string;
  issuePurpose?: string | null;
  creatorSub: string;
  creatorDisplayName?: string | null;
  ageSeconds: number;
  lineHash: string;
  processDefinitionVersion: number;
  approvalVersion: number;
  linesSummary?: ApprovalLineSummary[];
};

function purposeLabel(purpose: string | null | undefined, t: (k: string) => string): string | null {
  if (purpose === "partner_transfer") return t("trading.purposePartnerTransfer");
  if (purpose === "sale") return t("trading.purposeSale");
  if (purpose === "other") return t("trading.purposeOther");
  return null;
}

export function ApprovalsClient() {
  const t = useT();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const refresh = useCallback(async () => {
    const response = await adminApi("/api/v1/approvals/inbox");
    if (!response.ok) {
      throw new Error((await response.json()).error ?? t("admin.loadFailed"));
    }
    setTasks((await response.json()).data as Task[]);
  }, [t]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) {
        void refresh().catch((cause: Error) => {
          setError(cause.message);
          toastError(cause.message);
        });
      }
    });
    return () => {
      active = false;
    };
  }, [refresh]);

  useRefreshOnFocus(() =>
    refresh().catch((cause: Error) => {
      setError(cause.message);
    }),
  );

  async function decide(task: Task, decision: "approve" | "reject") {
    setBusy(task.approvalRequestId);
    setError("");
    try {
      const response = await adminApi(`/api/v1/approvals/${task.approvalRequestId}/decisions`, {
        method: "POST",
        headers: {
          "idempotency-key": crypto.randomUUID(),
          "if-match": String(task.approvalVersion),
        },
        body: JSON.stringify({
          decision,
          version: task.approvalVersion,
          ...(notes[task.approvalRequestId]?.trim() && {
            note: notes[task.approvalRequestId].trim(),
          }),
        }),
      });
      if (!response.ok) {
        throw new Error((await response.json()).error ?? t("admin.loadFailed"));
      }
      toastSuccess(
        `${
          decision === "approve"
            ? t("trading.approvalsToastApproved")
            : t("trading.approvalsToastRejected")
        }: ${task.documentNumber}`,
      );
      await refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : t("admin.loadFailed");
      setError(message);
      toastError(message);
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="w-full space-y-6">
      <PageHeader
        title={t("trading.approvalsTitle")}
        actions={
          <>
            <Button type="button" variant="outline" asChild>
              <Link href="/trading/partner-outbound">{t("trading.approvalsOutboundLink")}</Link>
            </Button>
            <Button type="button" variant="outline" asChild>
              <Link href="/trading/issues">{t("trading.approvalsIssuesLink")}</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                void refresh().catch((cause: Error) => {
                  setError(cause.message);
                  toastError(cause.message);
                })
              }
            >
              {t("trading.approvalsReload")}
            </Button>
          </>
        }
      />
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {!tasks.length ? (
        <p className="rounded-lg border border-dashed border-border bg-card px-6 py-10 text-sm text-muted-foreground">
          {t("trading.approvalsEmpty")}
        </p>
      ) : null}
      <ul className="w-full space-y-4">
        {tasks.map((task) => {
          const purpose = purposeLabel(task.issuePurpose, t);
          return (
            <li
              key={task.approvalRequestId}
              className="w-full space-y-4 rounded-lg border border-border bg-card p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    className="text-base font-semibold text-primary hover:underline"
                    href={`/trading/partner-outbound/${task.documentId}`}
                  >
                    {task.documentNumber}
                  </Link>
                  {purpose ? (
                    <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                      {purpose}
                    </span>
                  ) : null}
                </div>
                <span className="text-xs text-muted-foreground">
                  {t("trading.approvalsAgeMinutes")}: {Math.max(1, Math.floor(task.ageSeconds / 60))}
                </span>
              </div>

              <p className="text-sm text-muted-foreground">
                {t("trading.approvalsCreator")}:{" "}
                <span className="font-medium text-foreground">
                  {task.creatorDisplayName ?? t("trading.approvalsCreatorUnknown")}
                </span>
              </p>

              {task.linesSummary?.length ? (
                <div className="w-full overflow-x-auto rounded-md border border-border">
                  <table className="w-full table-fixed text-left text-xs">
                    <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">{t("inventory.colWarehouse")}</th>
                        <th className="px-3 py-2 font-medium">{t("inventory.colProduct")}</th>
                        <th className="px-3 py-2 font-medium">{t("inventory.colBatch")}</th>
                        <th className="px-3 py-2 text-right font-medium">{t("orders.colQty")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {task.linesSummary.map((line) => (
                        <tr key={line.lineNo}>
                          <td className="px-3 py-2">{line.warehouseName}</td>
                          <td className="px-3 py-2 font-medium">
                            {line.productName ?? t("nav.products")}
                            {line.variantSku ? ` · ${line.variantSku}` : ""}
                          </td>
                          <td className="px-3 py-2">{line.batchLocalCode}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-medium">
                            {line.quantity} {line.uomName}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              <label className="block space-y-1.5 text-sm font-medium">
                {t("trading.approvalsNote")}
                <Input
                  maxLength={2000}
                  value={notes[task.approvalRequestId] ?? ""}
                  onChange={(event) =>
                    setNotes((current) => ({
                      ...current,
                      [task.approvalRequestId]: event.target.value,
                    }))
                  }
                />
              </label>

              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  disabled={!!busy}
                  onClick={() => void decide(task, "approve")}
                >
                  {busy === task.approvalRequestId
                    ? t("admin.loading")
                    : t("trading.approvalsApprove")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!!busy || !notes[task.approvalRequestId]?.trim()}
                  onClick={() => void decide(task, "reject")}
                >
                  {t("trading.approvalsReject")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
