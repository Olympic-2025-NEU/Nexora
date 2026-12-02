// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { io } from "next/cache";
import { ResetPasswordClient } from "./ResetPasswordClient";

function resolveAccountUrl(): string | null {
  const fromEnv = process.env.OIDC_ACCOUNT_URL?.trim();
  if (fromEnv) return fromEnv;
  const port = process.env.KEYCLOAK_HOST_PORT?.trim();
  if (port) {
    return `http://127.0.0.1:${port}/realms/nexora/account/`;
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
