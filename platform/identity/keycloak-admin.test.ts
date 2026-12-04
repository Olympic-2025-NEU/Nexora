// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { test } from "node:test";
import { createKeycloakAdminClient } from "./keycloak-admin";

test("syncing an existing administrator preserves their OTP setting", async () => {
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  try {
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push(`${method} ${url}`);
      if (url.endsWith("/realms/master/protocol/openid-connect/token")) {
        return Response.json({ access_token: "admin-token", expires_in: 60 });
      }
      if (url.includes("/users?username=admin&exact=true")) {
        return Response.json([{ id: "existing-user", enabled: true }]);
      }
      if (url.endsWith("/roles/administrator")) {
        return Response.json({ id: "administrator-role", name: "administrator" });
      }
      if (url.endsWith("/users/existing-user/role-mappings/realm")) {
        return Response.json([{ id: "administrator-role", name: "administrator" }]);
      }
      throw new Error(`Unexpected Keycloak request: ${method} ${url}`);
    };

    const client = createKeycloakAdminClient({
      baseUrl: "http://keycloak",
      adminUsername: "bootstrap",
      adminPassword: "fixture",
    });
    const result = await client.provisionUser({
      username: "admin",
      displayName: "Admin",
      roles: ["administrator"],
    });
    assert.deepEqual(result, { keycloakSub: "existing-user", created: false });
    assert.equal(calls.some((call) => call.includes("/users/existing-user") && call.startsWith("PUT")), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
