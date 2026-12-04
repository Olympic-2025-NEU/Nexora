// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { PageHeader } from "@/app/components/ui/page-header";
import { adminApi } from "@/app/lib/admin-api";
import { useT } from "@/app/i18n/LocaleProvider";

type Task = {
  approvalRequestId: string;
  documentId: string;
  documentNumber: string;
  creatorSub: string;
  creatorName: string;
  ageSeconds: number;
  lineHash: string;
  processDefinitionVersion: number;
  approvalVersion: number;
};

export function ApprovalsClient() {
  const t = useT();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [waiting, setWaiting] = useState<Record<string, string>>({});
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
      if (active) void refresh().catch((cause: Error) => setError(cause.message));
    });
    return () => {
      active = false;
    };
  }, [refresh]);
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
      setWaiting((current) => ({
        ...current,
        [task.approvalRequestId]: t("trading.approvalsWaiting"),
      }));
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("admin.loadFailed"));
    } finally {
      setBusy("");
    }
  }
  return (
    <section className="w-full space-y-6">
      <PageHeader
        title={t("trading.approvalsTitle")}
        actions={<>
          <Button type="button" variant="outline" asChild><Link href="/trading/partner-outbound">{t("trading.approvalsOutboundLink")}</Link></Button>
          <Button type="button" variant="outline" asChild><Link href="/trading/issues">{t("trading.approvalsIssuesLink")}</Link></Button>
          <Button type="button" variant="outline" onClick={() => void refresh().catch((cause: Error) => setError(cause.message))}>{t("trading.approvalsReload")}</Button>
        </>}
      />
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : null}
      {Object.entries(waiting).map(([id, state]) => (
        <p role="status" key={id}>
          {state} ·{" "}
          <Link
            className="underline"
            href={`/trading/issues/${tasks.find((task) => task.approvalRequestId === id)?.documentId ?? ""}`}
          >
            {t("trading.approvalsViewIssue")}
          </Link>
        </p>
      ))}
      {!tasks.length ? <p className="rounded-lg border border-dashed border-border bg-card px-6 py-10 text-sm text-muted-foreground">{t("trading.approvalsEmpty")}</p> : null}
      <ul className="space-y-3">
        {tasks.map((task) => (
          <li key={task.approvalRequestId} className="space-y-3 rounded-lg border border-border bg-card p-5">
            <Link className="font-medium text-orange-700 hover:underline dark:text-orange-400" href={`/trading/issues/${task.documentId}`}>
              {task.documentNumber}
            </Link>
            <p className="text-sm text-muted-foreground">
              {t("trading.approvalsCreator")}: {task.creatorName} · {t("trading.approvalsAgeMinutes")}:{" "}
              {Math.floor(task.ageSeconds / 60)}
            </p>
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
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={!!busy || !!waiting[task.approvalRequestId]}
                onClick={() => void decide(task, "approve")}
              >
                {t("trading.approvalsApprove")}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={
                  !!busy ||
                  !!waiting[task.approvalRequestId] ||
                  !notes[task.approvalRequestId]?.trim()
                }
                onClick={() => void decide(task, "reject")}
              >
                {t("trading.approvalsReject")}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
