// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { adminApi } from "@/app/lib/admin-api";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { useT } from "@/app/i18n/LocaleProvider";
import { AssistantDraft } from "./assistant-draft";
import { RiskAlerts, type RiskAlertView, type RiskUnknownView } from "./risk-alerts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOT_CODE_RE = /[A-Z][A-Z0-9]*(?:[-_][A-Z0-9]+)+/;
const BATCH_ID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

type Chip = { kind: string; value: string; sourceId: string; asOf: string; verification: string };
type Candidate = { batchId: string; lotCode: string; issuer: string; productName: string; sourceId: string };
type MissingField = "lotCode" | "issuer";
type Answered = {
  status: "answered"; answer: string; connector: string | null; facts: Chip[]; sources: Chip[];
  auditRequestId: string; aiUnavailable: boolean; truncated: { balances: boolean; events: boolean };
  hidden: { balances: number; events: number }; toolCalls: number; requestId: string;
  riskAlerts?: RiskAlertView[]; riskUnknowns?: RiskUnknownView[];
};
type Ambiguous = { status: "ambiguous"; candidates: Candidate[]; requestId: string };
type NotFound = { status: "not_found"; hint: string; requestId: string };
type NeedsInput = { status: "needs_input"; missing: MissingField[]; prompt: string; requestId: string };
type Help = { status: "help"; requestId: string };
type ChatResult = Answered | Ambiguous | NotFound | NeedsInput | Help;
type AskBody = { question: string; batchId?: string; lotCode?: string; issuer?: string };
type Pending = AskBody & { missing: MissingField[] };
type ThreadMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  result?: ChatResult;
  error?: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function containsLotCode(value: string): boolean {
  return LOT_CODE_RE.test(value) || BATCH_ID_RE.test(value);
}

function toResult(value: unknown): ChatResult | null {
  if (!isRecord(value) || typeof value.status !== "string") return null;
  if (["answered", "ambiguous", "not_found", "needs_input", "help"].includes(value.status)) {
    return value as ChatResult;
  }
  return null;
}

function verificationLabel(value: string): string {
  if (value === "partner_asserted") return "partner_asserted";
  if (value === "missing") return "missing";
  return "local_verified";
}

function statusText(result: ChatResult, t: (key: string) => string): string {
  if (result.status === "answered") return t("assistant.answerTitle");
  if (result.status === "ambiguous") return t("assistant.ambiguousHint");
  if (result.status === "not_found") return t("assistant.notFound");
  if (result.status === "needs_input") return result.prompt;
  return t("assistant.help");
}

function ResultView({ result, loading, onPick, onOpenDraft, onRetry }: {
  result: ChatResult;
  loading: boolean;
  onPick: (candidate: Candidate) => void;
  onOpenDraft: (batchId: string) => void;
  onRetry: () => void;
}) {
  const t = useT();
  if (result.status === "needs_input" || result.status === "help") return null;

  const answeredBatchId = result.status === "answered"
    ? result.facts.find((fact) => fact.kind === "batchCode" && UUID_RE.test(fact.sourceId))?.sourceId ?? null
    : null;
  const retryButton = (
    <Button type="button" variant="outline" disabled={loading} onClick={onRetry}>
      {t("assistant.retry")}
    </Button>
  );
  const directDataLink = (
    <Link href="/inventory/balances" className="text-primary underline underline-offset-4">
      {t("assistant.directDataLink")}
    </Link>
  );

  if (result.status === "not_found") {
    return (
      <div className="rounded-lg border border-border bg-card p-4 space-y-2">
        <Link href={result.hint || "/trace"} className="text-sm text-primary underline underline-offset-4">
          {t("assistant.traceLink")}
        </Link>
      </div>
    );
  }

  if (result.status === "ambiguous") {
    return (
      <div className="rounded-lg border border-border bg-card p-4 space-y-3">
        <h3 className="font-medium">{t("assistant.ambiguousTitle")}</h3>
        <div className="space-y-2">
          {result.candidates.map((candidate) => (
            <div key={candidate.batchId} className="flex flex-col gap-2 rounded-md border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm">
                <p className="font-medium">{candidate.lotCode}</p>
                <p className="text-muted-foreground">{candidate.issuer} · {candidate.productName}</p>
                <p className="font-mono text-xs text-muted-foreground">{candidate.batchId}</p>
              </div>
              <Button type="button" variant="outline" disabled={loading} onClick={() => onPick(candidate)}>
                {t("assistant.select")}
              </Button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-4">
      <div className="space-y-2">
        <p className="text-sm leading-6">{result.answer}</p>
        <p className="text-xs text-muted-foreground">
          {t("assistant.verifiedLine").replace("{count}", String(result.toolCalls ?? 0))}
        </p>
        <div className="flex flex-wrap gap-2">
          {answeredBatchId ? (
            <Button type="button" variant="outline" onClick={() => onOpenDraft(answeredBatchId)}>
              {t("assistant.draft.prefill")}
            </Button>
          ) : null}
          {answeredBatchId ? (
            <Button type="button" variant="outline" asChild>
              <Link href={`/trace?batchId=${encodeURIComponent(answeredBatchId)}&direction=backward`}>
                Xem trên Trace
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      {result.aiUnavailable && !loading ? (
        <div role="alert" className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <p>{t("assistant.aiUnavailable")}</p>
          <div className="flex flex-wrap items-center gap-3">
            {retryButton}
            {directDataLink}
          </div>
        </div>
      ) : null}

      {result.connector ? (
        <div className="text-sm text-muted-foreground">
          <span className="font-medium">{t("assistant.connector")}: </span>{result.connector}
        </div>
      ) : null}

      <div className="space-y-2">
        <h3 className="text-sm font-medium">{t("assistant.sourceChip")}</h3>
        <div className="grid gap-2">
          {result.sources.map((chip, idx) => (
            <div key={`${chip.sourceId}-${chip.kind}-${idx}`} className="rounded-md border border-border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-muted px-2 py-0.5 text-xs">{chip.kind}</span>
                <span className="font-medium">{chip.value}</span>
                <span className="rounded border border-border px-2 py-0.5 text-xs">{verificationLabel(chip.verification)}</span>
              </div>
              <div className="mt-1 text-xs text-muted-foreground space-y-0.5">
                <p>{t("assistant.sourceChip")}:{" "}
                  <Link
                    href={UUID_RE.test(chip.sourceId)
                      ? `/trace?batchId=${encodeURIComponent(chip.sourceId)}&direction=backward`
                      : "/trace"}
                    className="font-mono underline underline-offset-2"
                  >
                    {chip.sourceId}
                  </Link>
                </p>
                <p>{t("assistant.asOf")}: <span className="font-mono">{chip.asOf}</span></p>
                <p>{t("assistant.verification")}: {chip.verification}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <RiskAlerts alerts={result.riskAlerts ?? []} unknowns={result.riskUnknowns ?? []} />
    </div>
  );
}

export function AssistantChat() {
  const t = useT();
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [lastAsk, setLastAsk] = useState<AskBody | null>(null);
  const [tab, setTab] = useState<"lookup" | "draft">("lookup");
  const [draftBatchId, setDraftBatchId] = useState<string | null>(null);
  const [draftSession, setDraftSession] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const messageId = useRef(0);

  useEffect(() => {
    const node = listRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, loading]);

  function pushMessage(message: Omit<ThreadMessage, "id">) {
    messageId.current += 1;
    setMessages((current) => [...current, { ...message, id: `msg-${messageId.current}` }]);
  }

  function openDraft(batchId: string) {
    setDraftBatchId(batchId);
    setDraftSession((value) => value + 1);
    setTab("draft");
  }

  async function ask(body: AskBody, displayText: string) {
    pushMessage({ role: "user", text: displayText });
    setLastAsk(body);
    setLoading(true);
    try {
      const res = await adminApi("/api/v1/ai/chat", { method: "POST", body: JSON.stringify(body) });
      const json = (await res.json().catch(() => null)) as unknown;
      const data = isRecord(json) && "data" in json ? json.data : json;
      const parsed = toResult(data);
      if (!res.ok || !parsed) {
        pushMessage({ role: "assistant", text: t("assistant.error"), error: true });
        return;
      }
      setPending(parsed.status === "needs_input" ? { ...body, missing: parsed.missing } : null);
      pushMessage({ role: "assistant", text: statusText(parsed, t), result: parsed });
    } catch {
      pushMessage({ role: "assistant", text: t("assistant.error"), error: true });
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = question.trim();
    if (!q || loading) return;
    setQuestion("");
    if (pending && !containsLotCode(q)) {
      const base: AskBody = {
        question: `${pending.question} ${q}`,
        ...(pending.batchId ? { batchId: pending.batchId } : {}),
        ...(pending.lotCode ? { lotCode: pending.lotCode } : {}),
        ...(pending.issuer ? { issuer: pending.issuer } : {}),
      };
      await ask(base, q);
      return;
    }
    setPending(null);
    await ask({ question: q }, q);
  }

  async function pick(candidate: Candidate) {
    const base = lastAsk ?? { question: question.trim() };
    setQuestion("");
    await ask({ ...base, question: base.question, batchId: candidate.batchId },
      `${t("assistant.select")}: ${candidate.lotCode}`);
  }

  function retry() {
    if (!lastAsk || loading) return;
    void ask(lastAsk, lastAsk.question);
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="shrink-0 space-y-2">
        <h1 className="text-xl font-semibold tracking-tight">{t("assistant.title")}</h1>
        <p className="text-xs text-muted-foreground">{t("assistant.hint")}</p>
        <p role="note" className="text-xs text-muted-foreground">{t("assistant.disclaimer")}</p>
      </div>

      <div className="flex shrink-0 gap-2" role="tablist" aria-label={t("assistant.title")}>
        <Button type="button" role="tab" aria-selected={tab === "lookup"}
          variant={tab === "lookup" ? "default" : "outline"} onClick={() => setTab("lookup")}>
          {t("assistant.lookupTab")}
        </Button>
        <Button type="button" role="tab" aria-selected={tab === "draft"}
          variant={tab === "draft" ? "default" : "outline"} onClick={() => setTab("draft")}>
          {t("assistant.draft.tab")}
        </Button>
      </div>

      <div className={tab === "lookup" ? "flex min-h-0 flex-1 flex-col gap-3" : "hidden"}>
        <div ref={listRef} aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
          {messages.length === 0 ? (
            <p className="rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground">
              {t("assistant.hint")}
            </p>
          ) : null}
          {messages.map((message) => (
            <div key={message.id} className="space-y-2">
              <div className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[92%] rounded-lg px-3 py-2 text-sm ${
                  message.role === "user"
                    ? "bg-primary text-primary-foreground"
                    : message.error
                      ? "border border-destructive/40 bg-destructive/10 text-destructive"
                      : "border border-border bg-muted/40"
                }`}>
                  <p className="whitespace-pre-wrap">{message.text}</p>
                  {message.error ? (
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <Button type="button" variant="outline" disabled={loading} onClick={retry}>
                        {t("assistant.retry")}
                      </Button>
                      <Link href="/inventory/balances" className="text-sm text-primary underline underline-offset-4">
                        {t("assistant.directDataLink")}
                      </Link>
                    </div>
                  ) : null}
                </div>
              </div>
              {message.result ? (
                <ResultView result={message.result} loading={loading} onPick={(candidate) => void pick(candidate)}
                  onOpenDraft={openDraft} onRetry={retry} />
              ) : null}
            </div>
          ))}
          {loading ? (
            <div className="flex justify-start">
              <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                {t("assistant.loading")}
              </div>
            </div>
          ) : null}
        </div>
        <form onSubmit={onSubmit} className="flex shrink-0 items-center gap-2 rounded-lg border border-border bg-card p-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">{t("assistant.questionLabel")}</span>
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={t("assistant.questionPlaceholder")}
              maxLength={300}
            />
          </label>
          <Button type="submit" disabled={loading || !question.trim()}>
            {t("assistant.submit")}
          </Button>
        </form>
      </div>

      <div className={tab === "draft" ? "min-h-0 flex-1 overflow-y-auto" : "hidden"}>
        <AssistantDraft key={draftSession} batchId={draftBatchId} />
      </div>
    </div>
  );
}
