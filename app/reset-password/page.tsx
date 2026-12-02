// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { io } from "next/cache";
import { ResetPasswordClient } from "./ResetPasswordClient";

function resolveAccountUrl(): string | null {
  const fromEnv = process.env.OIDC_ACCOUNT_URL?.trim();
  const base = fromEnv || (process.env.KEYCLOAK_HOST_PORT?.trim()
    ? `http://127.0.0.1:${process.env.KEYCLOAK_HOST_PORT.trim()}/realms/nexora/account/`
    : null);
  if (base) {
    return new URL("account-security/signing-in", `${base.replace(/\/$/, "")}/`).toString();
  }
  return null;
}

async function AccountSettings() {
  await io();
  return <ResetPasswordClient accountUrl={resolveAccountUrl()} />;
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <AccountSettings />
    </Suspense>
  );
}
