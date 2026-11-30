// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { MessageCircle, X } from "lucide-react";
import { useState } from "react";
import { AssistantChat } from "@/app/(erp)/assistant/_components/assistant-chat";
import { useT } from "@/app/i18n/LocaleProvider";

export function AssistantChatbox() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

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
        className="fixed bottom-6 right-6 z-50 flex h-12 w-12 items-center justify-center rounded-full border border-transparent bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-lg transition-all duration-200 hover:from-cyan-500 hover:to-teal-600 hover:scale-105"
      >
        <MessageCircle className="h-5 w-5" />
        <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" aria-hidden />
      </button>
      {mounted && (
        <div
          className={
            open
              ? "fixed bottom-24 right-6 z-50 flex max-h-[min(620px,calc(100vh_-_8rem))] w-[min(400px,calc(100vw_-_2rem))] flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-xl"
              : "hidden"
          }
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
            <span className="font-semibold">{t("nav.assistant")}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t("nav.close")}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <AssistantChat />
          </div>
        </div>
      )}
    </>
  );
}
