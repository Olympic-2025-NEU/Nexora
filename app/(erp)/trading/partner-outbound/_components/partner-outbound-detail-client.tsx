// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { startTransition, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@/app/components/ui/button";
import { PageHeader } from "@/app/components/ui/page-header";
import { useT } from "@/app/i18n/LocaleProvider";
import { adminApi } from "@/app/lib/admin-api";
import { toastError, toastSuccess } from "@/app/lib/toast";
import { useRefreshOnFocus } from "@/app/lib/use-refresh-on-focus";
import { parseDestinationPartner } from "../_lib/destination-partner-note";
import {
  responseError,
  sendPartnerOutboundNotice,
  statusLabel,
  type IssueDocument,
  type Transfer,
  type TransferOptions,
} from "../_lib/partner-outbound-shared";

export function PartnerOutboundDetailClient() {
  const t = useT();
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  const [doc, setDoc] = useState<IssueDocument | null>(null);
  const [transferPartners, setTransferPartners] = useState<TransferOptions["partners"]>([]);
  const [existingTransfer, setExistingTransfer] = useState<Transfer | null>(null);
  const [transferEligible, setTransferEligible] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notifyBusy, setNotifyBusy] = useState(false);

  const partnerIdFromNote = parseDestinationPartner(doc?.note);
  const partnerName =
    transferPartners.find((p) => p.id === (existingTransfer?.destinationPartnerId || partnerIdFromNote))
      ?.displayName
    ?? existingTransfer?.destinationPartnerName
    ?? null;

  const load = useCallback(async () => {
    if (!id) return;
    const response = await adminApi(`/api/v1/issues/${id}`);
    if (!response.ok) throw await responseError(response, t);
    setDoc((await response.json()).data as IssueDocument);
  }, [id, t]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        setError("");
        await load();
      } catch (err) {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : t("admin.loadFailed");
          setError(message);
          toastError(message);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load, t]);

  useRefreshOnFocus(() =>
    load().catch((err: Error) => {
      setError(err.message);
    }),
  );

  useEffect(() => {
    const ready = doc?.status === "confirmed" && doc.purpose === "partner_transfer";
    if (!ready || !doc) {
      startTransition(() => {
        setTransferEligible(false);
        setExistingTransfer(null);
      });
      return;
    }
    let cancelled = false;
    void Promise.all([
      adminApi("/api/v1/transfers?options=1"),
      adminApi(`/api/v1/transfers?linkedIssueId=${encodeURIComponent(doc.id)}`),
    ])
      .then(async ([optionsResponse, existingResponse]) => {
        if (!optionsResponse.ok) throw await responseError(optionsResponse, t);
        if (!existingResponse.ok) throw await responseError(existingResponse, t);
        const options = (await optionsResponse.json()) as { data: TransferOptions };
        const existing = (await existingResponse.json()) as { data: Transfer[] };
        const nextTransfer = existing.data[0] ?? null;
        if (!cancelled) {
          setExistingTransfer(nextTransfer);
          setTransferPartners(options.data.partners ?? []);
          setTransferEligible(
            options.data.issues.some((row) => row.id === doc.id) ||
              nextTransfer?.status === "draft" ||
              nextTransfer?.status === "confirmed",
          );
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setTransferEligible(false);
          setError(err.message);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [doc, t]);

  useEffect(() => {
    let cancelled = false;
    void adminApi("/api/v1/transfers?options=1")
      .then(async (response) => {
        if (!response.ok || cancelled) return;
        const body = (await response.json()) as { data: TransferOptions };
        setTransferPartners(body.data.partners ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function sendNotice(issue: IssueDocument, existing?: Transfer | null) {
    const destinationPartnerId =
      existing?.destinationPartnerId || parseDestinationPartner(issue.note) || "";
    if (!destinationPartnerId) {
      throw new Error(t("trading.partnerOutboundRecipientRequired"));
    }
    setNotifyBusy(true);
    try {
      const transfer = await sendPartnerOutboundNotice(
        {
          issueId: issue.id,
          destinationPartnerId,
          existingTransfer: existing ?? null,
        },
        t,
      );
      setExistingTransfer(transfer);
      setTransferEligible(false);
      toastSuccess(t("trading.partnerOutboundNoticeSentSuccess"));
      return transfer;
    } finally {
      setNotifyBusy(false);
    }
  }

  async function act(action: "submit" | "confirm" | "cancel") {
    if (!doc) return;
    setBusy(true);
    setError("");
    try {
      const response = await adminApi(`/api/v1/issues/${doc.id}/${action}`, {
        method: "POST",
        headers: {
          "if-match": String(doc.version),
          ...(action === "confirm" ? { "idempotency-key": crypto.randomUUID() } : {}),
        },
        body: "{}",
      });
      if (!response.ok) throw await responseError(response, t);
      const detail = await adminApi(`/api/v1/issues/${doc.id}`);
      if (!detail.ok) throw await responseError(detail, t);
      const updated = (await detail.json()).data as IssueDocument;
      setDoc(updated);
      if (action === "submit") toastSuccess(t("trading.partnerOutboundToastSubmitted"));
      if (action === "cancel") toastSuccess(t("trading.partnerOutboundToastCancelled"));
      if (action === "confirm") {
        toastSuccess(t("trading.partnerOutboundToastConfirmed"));
        try {
          await sendNotice(updated, existingTransfer);
        } catch (notifyErr) {
          const message =
            notifyErr instanceof Error
              ? notifyErr.message
              : t("trading.partnerOutboundNoticeFailed");
          setError(message);
          toastError(message);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : t("admin.loadFailed");
      setError(message);
      toastError(message);
    } finally {
      setBusy(false);
    }
  }

  async function retryNotice() {
    if (!doc) return;
    setError("");
    try {
      await sendNotice(doc, existingTransfer);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t("trading.partnerOutboundNoticeFailed");
      setError(message);
      toastError(message);
    }
  }

  if (!doc && !error) {
    return (
      <section className="w-full space-y-6">
        <p className="text-sm text-muted-foreground">{t("admin.loading")}</p>
      </section>
    );
  }

  if (!doc) {
    return (
      <section className="w-full space-y-6">
        <PageHeader
          title={t("trading.partnerOutboundTitle")}
          actions={
            <Button type="button" variant="outline" asChild>
              <Link href="/trading/partner-outbound">{t("trading.partnerOutboundBackToList")}</Link>
            </Button>
          }
        />
        <p role="alert" className="text-sm text-destructive">
          {error || t("admin.loadFailed")}
        </p>
      </section>
    );
  }

  const noticeSent = existingTransfer?.status === "confirmed";
  const needsRetry =
    doc.status === "confirmed" &&
    !noticeSent &&
    (Boolean(partnerIdFromNote) || existingTransfer?.status === "draft");

  return (
    <section className="w-full space-y-4">
      <PageHeader
        title={
          <>
            <span>{doc.documentNumber}</span>
            <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
              {statusLabel(t, doc.status)}
            </span>
          </>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" asChild>
              <Link href="/trading/partner-outbound">{t("trading.partnerOutboundBackToList")}</Link>
            </Button>
            <Button type="button" variant="outline" asChild>
              <Link href={`/trading/issues/${doc.id}`}>{t("trading.partnerOutboundOpenIssue")}</Link>
            </Button>
          </div>
        }
      />

      <ol className="grid w-full gap-1 border-b border-border pb-2 text-xs leading-snug text-muted-foreground sm:grid-cols-2 xl:grid-cols-4">
        <li>{t("trading.partnerOutboundStepCreateShort")}</li>
        <li>{t("trading.partnerOutboundStepApproveShort")}</li>
        <li>{t("trading.partnerOutboundStepConfirmShort")}</li>
        <li>{t("trading.partnerOutboundStepNotifyShort")}</li>
      </ol>

      {partnerName ? (
        <p className="text-sm text-muted-foreground">
          {t("trading.partnerOutboundRecipient")}:{" "}
          <strong className="text-foreground">{partnerName}</strong>
        </p>
      ) : null}

      {doc.status === "draft" ? (
        <p className="text-sm text-muted-foreground" role="status">
          {t("trading.partnerOutboundNextDraft")}
        </p>
      ) : null}
      {doc.status === "pending_approval" ? (
        <div className="space-y-1 text-sm text-muted-foreground" role="status">
          <p>{t("trading.partnerOutboundNextPending")}</p>
          <p>{t("trading.partnerOutboundApproveElsewhere")}</p>
          {doc.lines.some((line) => !line.sources?.length) ? (
            <p className="text-amber-700 dark:text-amber-400">
              {t("trading.partnerOutboundMissingSources")}
            </p>
          ) : null}
        </div>
      ) : null}
      {doc.status === "approved" ? (
        <p className="text-sm text-muted-foreground" role="status">
          {t("trading.partnerOutboundNextApprovedAuto")}
        </p>
      ) : null}
      {doc.status === "confirmed" && noticeSent ? (
        <p
          className="rounded-lg border border-emerald-600/30 bg-emerald-600/10 p-4 text-sm"
          role="status"
        >
          {t("trading.partnerOutboundNoticeSentSuccess")}
          {existingTransfer ? (
            <>
              {" "}
              <Link
                className="font-semibold underline"
                href={`/trading/transfers/${existingTransfer.id}`}
              >
                {existingTransfer.documentNumber}
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      {doc.status === "confirmed" && !noticeSent && !transferEligible && !partnerIdFromNote ? (
        <p className="text-sm text-muted-foreground" role="status">
          {t("trading.partnerOutboundNextNotifyGate")}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex w-full flex-wrap justify-end gap-2">
        {doc.status === "draft" ? (
          <Button disabled={busy} onClick={() => void act("submit")}>
            {t("trading.partnerOutboundSubmit")}
          </Button>
        ) : null}
        {doc.status === "pending_approval" ? (
          <Button variant="outline" asChild>
            <Link href="/trading/approvals">{t("trading.partnerOutboundApprovals")}</Link>
          </Button>
        ) : null}
        {doc.status === "approved" ? (
          <Button
            disabled={busy || notifyBusy || doc.approval?.state !== "approved"}
            onClick={() => void act("confirm")}
          >
            {busy || notifyBusy
              ? t("admin.loading")
              : t("trading.partnerOutboundConfirmIssue")}
          </Button>
        ) : null}
        {needsRetry ? (
          <Button disabled={busy || notifyBusy} onClick={() => void retryNotice()}>
            {notifyBusy ? t("admin.loading") : t("trading.partnerOutboundRetryNotice")}
          </Button>
        ) : null}
        {["draft", "pending_approval", "approved"].includes(doc.status) ? (
          <Button variant="outline" disabled={busy} onClick={() => void act("cancel")}>
            {t("trading.partnerOutboundCancel")}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
