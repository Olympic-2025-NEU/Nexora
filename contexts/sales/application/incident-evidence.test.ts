// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { test } from "node:test";
import { prepareIncidentEvidenceFiles } from "./incident-evidence";

test("prepareIncidentEvidenceFiles accepts PNG and rejects unknown magic", () => {
  const png = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);
  const ok = prepareIncidentEvidenceFiles([{ name: "a.png", bytes: png }]);
  assert.equal(ok.length, 1);
  assert.equal(ok[0]?.fileType, "image");
  assert.match(ok[0]?.checksumSha256 ?? "", /^[0-9a-f]{64}$/);

  assert.throws(
    () => prepareIncidentEvidenceFiles([{ name: "x.bin", bytes: Buffer.from("not-an-image") }]),
    (err: { code?: string }) => err.code === "INCIDENT_EVIDENCE_TYPE",
  );
});
