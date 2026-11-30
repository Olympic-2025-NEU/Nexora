// SPDX-License-Identifier: AGPL-3.0-only
/** Demo helper: grant administrator to KC_DEV_USERNAME on an instance. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { PrismaClient } from "@prisma/client";

if (process.env.DEMO_ONLY !== "true") {
  console.error("DEMO_ONLY=true required");
  process.exit(1);
}

const slot = process.argv[2];
if (!/^[abc]$/.test(slot ?? "")) {
  console.error("Usage: DEMO_ONLY=true node deploy/scripts/grant-admin-dev-staff.mjs b");
  process.exit(1);
}

const root = resolve(import.meta.dirname, "../..");
const env = parseEnv(readFileSync(resolve(root, "deploy/instances", `${slot}.env`), "utf8"));
const username = env.KC_DEV_USERNAME || "dev-staff";
const base = `http://127.0.0.1:${env.KEYCLOAK_HOST_PORT}`;

async function adminToken() {
  const response = await fetch(`${base}/realms/master/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "password",
      client_id: "admin-cli",
      username: env.KC_BOOTSTRAP_ADMIN_USERNAME,
      password: env.KC_BOOTSTRAP_ADMIN_PASSWORD,
    }),
  });
  const json = await response.json();
  if (!json.access_token) throw new Error(`admin token failed: ${JSON.stringify(json)}`);
  return json.access_token;
}

const token = await adminToken();
const users = await fetch(
  `${base}/admin/realms/nexora/users?username=${encodeURIComponent(username)}&exact=true`,
  { headers: { authorization: `Bearer ${token}` } },
).then((r) => r.json());
if (!Array.isArray(users) || !users[0]?.id) {
  throw new Error(`Keycloak user not found: ${username}`);
}
const sub = users[0].id;

const url = new URL(env.APP_DATABASE_URL);
url.hostname = "127.0.0.1";
url.port = env.POSTGRES_HOST_PORT;
const db = new PrismaClient({ datasources: { db: { url: url.href } } });
try {
  const member = await db.membership.findUnique({
    where: { keycloakSub: sub },
    include: { roles: true },
  });
  if (!member) throw new Error(`No membership for ${username} sub=${sub}`);
  await db.membership.update({
    where: { id: member.id },
    data: { role: "administrator", status: "active", version: { increment: 1 } },
  });
  await db.membershipRoleRow.upsert({
    where: { membershipId_role: { membershipId: member.id, role: "administrator" } },
    create: { membershipId: member.id, role: "administrator" },
    update: {},
  });
  // Keep existing job roles; ensure common clerk roles remain if present.
  const after = await db.membership.findUniqueOrThrow({
    where: { id: member.id },
    include: { roles: true },
  });
  console.log(
    JSON.stringify(
      {
        slot,
        username,
        sub,
        beforeRoles: member.roles.map((r) => r.role),
        afterPrimary: after.role,
        afterRoles: after.roles.map((r) => r.role).sort(),
      },
      null,
      2,
    ),
  );
} finally {
  await db.$disconnect();
}
