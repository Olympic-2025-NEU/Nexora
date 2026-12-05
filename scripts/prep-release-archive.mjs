#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * P13-T06 — prepare a reproducible source .tar.gz + sha256 via `git archive`.
 * Does NOT create git tags or GitHub releases (owner cuts tag after merge to main).
 *
 * Usage (repo root = package root):
 *   node scripts/prep-release-archive.mjs [output-dir]
 *
 * Env:
 *   RELEASE_PREFIX — archive basename prefix (default: nexora-<package.json version>)
 *
 * Procedure: documents/submission/RELEASE-v0.1.0.md
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const nexoraRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(process.argv[2] ?? resolve(nexoraRoot, "dist/release"));

const pkg = JSON.parse(readFileSync(resolve(nexoraRoot, "package.json"), "utf8"));
const appVersion = typeof pkg.version === "string" && pkg.version ? pkg.version : "0.1.0";
const prefix = process.env.RELEASE_PREFIX ?? `nexora-${appVersion}`;

function git(args) {
  const r = spawnSync("git", args, { cwd: nexoraRoot, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr || r.stdout}`);
  return r.stdout.trim();
}

function latestPrismaMigrationTip() {
  try {
    const dirs = readdirSync(resolve(nexoraRoot, "prisma/migrations"), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    return dirs.length ? dirs[dirs.length - 1] : "unknown";
  } catch {
    return "unknown";
  }
}

const commit = git(["rev-parse", "HEAD"]);
const short = commit.slice(0, 12);
const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const base = `${prefix}-${short}`;
mkdirSync(outDir, { recursive: true });

const tarPath = resolve(outDir, `${base}.tar.gz`);
const archived = spawnSync(
  "git",
  ["archive", "--format=tar.gz", `-o`, tarPath, "HEAD"],
  { cwd: nexoraRoot, encoding: "utf8" },
);
if (archived.status !== 0) {
  throw new Error(`git archive failed: ${archived.stderr || archived.stdout}`);
}

const sha256 = createHash("sha256").update(readFileSync(tarPath)).digest("hex");
const sumPath = resolve(outDir, `${base}.tar.gz.sha256`);
writeFileSync(sumPath, `${sha256}  ${base}.tar.gz\n`, "utf8");

const meta = {
  createdAt: new Date().toISOString(),
  stamp,
  branch,
  commit,
  short,
  appVersion,
  releaseTag: `v${appVersion}`,
  archive: tarPath,
  sha256,
  bytes: statSync(tarPath).size,
  prismaTip: latestPrismaMigrationTip(),
  bpmn: "goods-issue-approval",
  openapi: "contracts/openapi/nexora-v1.yaml",
  sbomPointers: [
    "documents/phase-plan/evidence/npm-license-inventory.json",
    "npm run check:licenses",
    "npm run check:spdx",
  ],
  imageDigestsDemo: {
    note: "Rebuild Compose app images after annotated tag v" + appVersion + " on main; do not reuse stale digests as release pins",
  },
  tagStatus: `NOT_CREATED_ON_THIS_RUN — owner creates annotated tag v${appVersion} on main per documents/submission/RELEASE-v0.1.0.md`,
};
writeFileSync(resolve(outDir, `${base}.meta.json`), `${JSON.stringify(meta, null, 2)}\n`);
console.log(JSON.stringify({ result: "PASS", ...meta }, null, 2));
