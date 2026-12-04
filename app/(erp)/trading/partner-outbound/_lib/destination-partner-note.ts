// SPDX-License-Identifier: AGPL-3.0-only

const DEST_PREFIX = "__nexoraDestinationPartnerId__:";

/** Persist intended receiving partner on the goods-issue note (no schema change). */
export function embedDestinationPartner(note: string | undefined, partnerId: string): string {
  const rest = stripDestinationPartnerMarker(note ?? "");
  return `${DEST_PREFIX}${partnerId}${rest ? `\n${rest}` : ""}`;
}

export function parseDestinationPartner(note: string | null | undefined): string | null {
  const match = new RegExp(`^${DEST_PREFIX}([0-9a-f-]{36})`, "i").exec((note ?? "").trim());
  return match?.[1] ?? null;
}

export function displayNote(note: string | null | undefined): string {
  return stripDestinationPartnerMarker(note ?? "").trim();
}

function stripDestinationPartnerMarker(note: string): string {
  return note.replace(new RegExp(`^${DEST_PREFIX}[^\\n]*\\n?`, "i"), "");
}
