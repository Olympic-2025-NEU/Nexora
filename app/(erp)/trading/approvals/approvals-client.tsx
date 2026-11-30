// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { adminApi } from "@/app/lib/admin-api";
import { useT } from "@/app/i18n/LocaleProvider";

type Task = {
  approvalRequestId: string;
  documentId: string;
  documentNumber: string;
  creatorSub: string;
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
    <main className="mx-auto max-w-5xl space-y-5">
      <h1 className="text-2xl font-semibold">{t("trading.approvalsTitle")}</h1>
      <div className="flex flex-wrap gap-4 text-sm">
        <Link className="underline" href="/trading/partner-outbound">
          {t("trading.approvalsOutboundLink")}
        </Link>
        <Link className="underline" href="/trading/issues">
          {t("trading.approvalsIssuesLink")}
        </Link>
        <button
          type="button"
          className="underline"
          onClick={() => void refresh().catch((cause: Error) => setError(cause.message))}
        >
          {t("trading.approvalsReload")}
        </button>
      </div>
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
      {!tasks.length ? <p>{t("trading.approvalsEmpty")}</p> : null}
      <ul className="space-y-4">
        {tasks.map((task) => (
          <li key={task.approvalRequestId} className="space-y-2 rounded border p-4">
            <Link className="font-medium underline" href={`/trading/issues/${task.documentId}`}>
              {task.documentNumber}
            </Link>
            <p className="text-sm text-muted-foreground">
              {t("trading.approvalsCreator")}: {task.creatorSub} · {t("trading.approvalsAgeMinutes")}:{" "}
              {Math.floor(task.ageSeconds / 60)}
            </p>
            <label className="block text-sm">
              {t("trading.approvalsNote")}
              <input
                className="mt-1 block w-full border p-2"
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
            <div className="flex gap-4">
              <button
                type="button"
                disabled={!!busy || !!waiting[task.approvalRequestId]}
                onClick={() => void decide(task, "approve")}
              >
                {t("trading.approvalsApprove")}
              </button>
              <button
                type="button"
                disabled={
                  !!busy ||
                  !!waiting[task.approvalRequestId] ||
                  !notes[task.approvalRequestId]?.trim()
                }
                onClick={() => void decide(task, "reject")}
              >
                {t("trading.approvalsReject")}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
