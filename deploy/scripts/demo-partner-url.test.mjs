// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  demoEventEndpoint,
  demoTokenEndpoint,
  workerReachableOrigin,
} from "./demo-partner-url.mjs";

test("loopback PUBLIC_BASE_URL rewrites to host.docker.internal for workers", () => {
  assert.equal(
    workerReachableOrigin("http://127.0.0.1:19081"),
    "http://host.docker.internal:19081",
  );
  assert.equal(
    workerReachableOrigin("https://localhost:19444/"),
    "https://host.docker.internal:19444",
  );
  assert.equal(
    demoEventEndpoint("http://127.0.0.1:19081"),
    "http://host.docker.internal:19081/api/v1/federation/events",
  );
  assert.equal(
    demoTokenEndpoint("http://127.0.0.1:19080"),
    "http://host.docker.internal:19080/realms/nexora/protocol/openid-connect/token",
  );
});

test("public HTTPS origins stay unchanged (prod parity)", () => {
  assert.equal(
    workerReachableOrigin("https://erp.dn-b.vn"),
    "https://erp.dn-b.vn",
  );
  assert.equal(
    demoEventEndpoint("https://erp.dn-b.vn"),
    "https://erp.dn-b.vn/api/v1/federation/events",
  );
});
