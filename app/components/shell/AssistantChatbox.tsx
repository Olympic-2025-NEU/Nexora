// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { Maximize2, MessageCircle, Minimize2, X } from "lucide-react";
import { useState } from "react";
import { AssistantChat } from "@/app/(erp)/assistant/_components/assistant-chat";
import { useT } from "@/app/i18n/LocaleProvider";

export function AssistantChatbox() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [expanded, setExpanded] = useState(false);

  function showPanel() {
    if (!mounted) setMounted(true);
    setOpen(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={showPanel}
        aria-label={t("nav.assistant")}
        className="fixed bottom-6 right-6 z-50 flex h-12 w-12 items-center justify-center rounded-full border border-border bg-card text-card-foreground shadow-lg transition-colors duration-200 hover:border-transparent hover:bg-cyan-600 hover:text-white"
      >
        <MessageCircle className="h-5 w-5" />
        <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-card" aria-hidden />
      </button>
      {mounted && (
        <div
          className={
            open
              ? `fixed bottom-24 right-6 z-50 flex flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-xl transition-all duration-200 ${
                expanded
                  ? "h-[min(85vh,calc(100vh_-_8rem))] w-[min(720px,92vw)]"
                  : "h-[min(620px,calc(100vh_-_8rem))] w-[min(400px,calc(100vw_-_2rem))]"}`
              : "hidden"
          }
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
            <span className="font-semibold">{t("nav.assistant")}</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                aria-label={t(expanded ? "assistant.collapse" : "assistant.expand")}
                aria-expanded={expanded}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t("nav.close")}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden p-4">
            <AssistantChat />
          </div>
        </div>
      )}
    </>
  );
}
