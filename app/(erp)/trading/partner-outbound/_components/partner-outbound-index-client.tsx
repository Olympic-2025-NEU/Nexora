// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { PageHeader } from "@/app/components/ui/page-header";
import { useT } from "@/app/i18n/LocaleProvider";
import { adminApi } from "@/app/lib/admin-api";
import { toastError } from "@/app/lib/toast";
import { useRefreshOnFocus } from "@/app/lib/use-refresh-on-focus";
import {
  type IssueDocument,
  responseError,
  statusLabel,
} from "../_lib/partner-outbound-shared";

export function PartnerOutboundIndexClient() {
  const t = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const legacyIssueId = searchParams.get("issueId")?.trim() || "";
  const [docs, setDocs] = useState<IssueDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!legacyIssueId) return;
    router.replace(`/trading/partner-outbound/${encodeURIComponent(legacyIssueId)}`);
  }, [legacyIssueId, router]);

  const load = useCallback(async () => {
    const response = await adminApi("/api/v1/issues");
    if (!response.ok) throw await responseError(response, t);
    const rows = ((await response.json()).data ?? []) as IssueDocument[];
    setDocs(rows.filter((d) => d.purpose === "partner_transfer"));
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        setLoading(true);
        setError("");
        await load();
      } catch (err) {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : t("admin.loadFailed");
          setError(message);
          toastError(message);
        }
      } finally {
        if (!cancelled) setLoading(false);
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

  return (
    <section className="w-full space-y-4">
      <PageHeader
        title={t("trading.partnerOutboundTitle")}
        actions={
          <>
            <Button type="button" variant="outline" asChild>
              <Link href="/trading/approvals">{t("trading.partnerOutboundApprovals")}</Link>
            </Button>
            <Button type="button" variant="outline" asChild>
              <Link href="/pos">{t("nav.pos")}</Link>
            </Button>
            <Button type="button" asChild>
              <Link href="/trading/partner-outbound/new">
                <Plus className="mr-1.5 h-4 w-4" />
                {t("trading.partnerOutboundCreateIssue")}
              </Link>
            </Button>
          </>
        }
      />

      <ol className="grid w-full gap-1 border-b border-border pb-2 text-xs leading-snug text-muted-foreground sm:grid-cols-2 xl:grid-cols-4">
        <li>{t("trading.partnerOutboundStepCreateShort")}</li>
        <li>{t("trading.partnerOutboundStepApproveShort")}</li>
        <li>{t("trading.partnerOutboundStepConfirmShort")}</li>
        <li>{t("trading.partnerOutboundStepNotifyShort")}</li>
      </ol>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="w-full space-y-2">
        <h2 className="text-sm font-semibold">{t("trading.partnerOutboundListHint")}</h2>
        <div className="w-full overflow-x-auto rounded-lg border border-border">
          <table className="w-full table-fixed text-left text-sm">
            <colgroup>
              <col className="w-[34%]" />
              <col className="w-[18%]" />
              <col className="w-[18%]" />
              <col className="w-[30%]" />
            </colgroup>
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">{t("trading.colNumber")}</th>
                <th className="px-3 py-2 font-medium">{t("trading.colStatus")}</th>
                <th className="px-3 py-2 font-medium">{t("trading.colTime")}</th>
                <th className="px-3 py-2 font-medium">{t("admin.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-muted-foreground">
                    {t("admin.loading")}
                  </td>
                </tr>
              ) : docs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-muted-foreground">
                    {t("trading.emptyHistory")}
                  </td>
                </tr>
              ) : (
                docs.map((doc) => (
                  <tr key={doc.id} className="border-b border-border/70 last:border-0">
                    <td className="px-3 py-2.5 align-middle">
                      <button
                        type="button"
                        className="font-medium text-primary hover:underline"
                        onClick={() => router.push(`/trading/partner-outbound/${doc.id}`)}
                      >
                        {doc.documentNumber}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 align-middle">{statusLabel(t, doc.status)}</td>
                    <td className="px-3 py-2.5 align-middle text-muted-foreground">
                      {new Date(doc.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-3 py-2.5 align-middle">
                      <Link
                        className="text-muted-foreground underline-offset-2 hover:underline"
                        href={`/trading/issues/${doc.id}`}
                      >
                        {t("trading.partnerOutboundOpenIssue")}
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
