// SPDX-License-Identifier: AGPL-3.0-only
import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { DomainError } from "@/platform/kernel/errors";

const IMAGE_MAX = 10 * 1024 * 1024;
const VIDEO_MAX = 30 * 1024 * 1024;
const MAX_FILES = 5;

const MAGIC: { fileType: "image" | "video"; ext: string; test: (buf: Buffer) => boolean }[] = [
  { fileType: "image", ext: ".jpg", test: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    fileType: "image",
    ext: ".png",
    test: (b) => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    fileType: "image",
    ext: ".webp",
    test: (b) => b.length >= 12 && b.subarray(0, 4).toString("ascii") === "RIFF"
      && b.subarray(8, 12).toString("ascii") === "WEBP",
  },
  {
    fileType: "video",
    ext: ".mp4",
    test: (b) => b.length >= 8 && b.subarray(4, 8).toString("ascii") === "ftyp",
  },
];

export type PreparedEvidence = {
  id: string;
  filePath: string;
  fileType: "image" | "video";
  checksumSha256: string;
  bytes: Buffer;
};

function rootDir() {
  const override = process.env.NEXORA_INCIDENT_EVIDENCE_DIR;
  if (override) return resolve(/* turbopackIgnore: true */ override);
  return join(/* turbopackIgnore: true */ process.cwd(), "data", "incident-evidence");
}

export function prepareIncidentEvidenceFiles(files: { name: string; bytes: Buffer }[]): PreparedEvidence[] {
  if (files.length > MAX_FILES) throw new DomainError("INCIDENT_EVIDENCE_LIMIT", 422);
  return files.map((file) => {
    const match = MAGIC.find((row) => row.test(file.bytes));
    if (!match) throw new DomainError("INCIDENT_EVIDENCE_TYPE", 415);
    const max = match.fileType === "video" ? VIDEO_MAX : IMAGE_MAX;
    if (file.bytes.length === 0 || file.bytes.length > max) {
      throw new DomainError("INCIDENT_EVIDENCE_SIZE", 413);
    }
    const checksumSha256 = createHash("sha256").update(file.bytes).digest("hex");
    const id = randomUUID();
    const safeExt = match.ext || extname(file.name).toLowerCase() || ".bin";
    return {
      id,
      filePath: join(id + safeExt),
      fileType: match.fileType,
      checksumSha256,
      bytes: file.bytes,
    };
  });
}

/** Persist prepared evidence under incident id. Returns DB rows (relative paths). */
export async function persistIncidentEvidence(
  incidentId: string,
  prepared: PreparedEvidence[],
): Promise<Omit<PreparedEvidence, "bytes">[]> {
  if (prepared.length === 0) return [];
  const dir = join(/* turbopackIgnore: true */ rootDir(), incidentId);
  await mkdir(dir, { recursive: true });
  const saved: Omit<PreparedEvidence, "bytes">[] = [];
  for (const item of prepared) {
    const absolute = join(/* turbopackIgnore: true */ dir, item.filePath);
    await writeFile(absolute, item.bytes, { flag: "wx" });
    saved.push({
      id: item.id,
      filePath: join(incidentId, item.filePath).replaceAll("\\", "/"),
      fileType: item.fileType,
      checksumSha256: item.checksumSha256,
    });
  }
  return saved;
}
