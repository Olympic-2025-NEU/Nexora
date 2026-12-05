# Demo runbook — 15 phút (OLP PMNM 2026)

**Audience:** presenter + teammate following from fresh seed.  
**Stack:** Compose instance A (minimum); B/C if RAM allows (≥12 GiB free).  
**Network:** A↔B↔C federation on **Docker internal network** only — public Internet / domain = roadmap **R1** (do not claim live Internet).  
**Do not** call OT readings or Compose/CI a production twin or GitOps Done.

Product version shown in UI/health: **`0.1.0`** (`package.json` → `NEXT_PUBLIC_APP_VERSION`). Contest tag: **`v0.1.0`** when published.

## Prep (trước giờ demo, ~10–20 phút)

1. Clean install theo [README](../../README.md) / [deploy/README.md](../../deploy/README.md) (prefer tag `v0.1.0`) hoặc reuse project đã smoke.
2. Seed synthetic fixtures (`seed.sh` / `seed-abc.mjs` theo [demo-fixtures.md](../phase-plan/demo-fixtures.md)).
3. Flowable BPMN: `bash deploy/scripts/deploy-flowable.sh a <project>`.
4. Optional: `npm run test:e2e:abc` (topology+contract) và `npm run test:e2e:abc:a-api`.
5. **Video fallback:** record A→B→C (or A-only + topology) once before finals; store offline — use if live OOM (KL-05).
6. Backup path: [backup-restore.md](../../deploy/backup-restore.md); known gaps: [known-limitations.md](../phase-plan/evidence/known-limitations.md).
7. Chủ dự án đã báo kiểm tra thủ công **PASS** ([bản ghi](../phase-plan/evidence/owner-manual-demo-2026-12-05.md)); G11 multi-actor checklist vẫn cần commit và kết quả từng bước để ký: [G11-manual-rehearsal.md](../phase-plan/evidence/G11-manual-rehearsal.md).

## Timeline 15 phút

| Phút | Mục tiêu đề thi | Thao tác / lệnh / URL |
| ---: | --- | --- |
| 0–1 | Mở đầu + phạm vi | Nexora = truy xuất liên DN + **Private DB**; **AGPL**; MVP M01–M04 — không finance/CRM/POS đầy đủ |
| 1–3 | Lõi headless qua API | `GET {PUBLIC_BASE_URL}/gateway/ping` → 200; health live; OpenAPI `contracts/openapi/nexora-v1.yaml` |
| 3–5 | H-P-D-I (DX-Lab) | Mở DX-Lab: Human / Process / Data / Intelligence — một màn hình mỗi chữ |
| 5–8 | A→B→C DB riêng | 3 instance env/ports trên Docker nội bộ; nếu chỉ A live: topology assert + giải thích federation; đủ RAM: live UI hoặc `DEMO_ONLY=true npm run test:e2e:abc:live` |
| 8–10 | Flowable thật | Issue goods → Approver ≠ creator → confirm; definition `goods-issue-approval` |
| 10–11 | AI Draft (HITL) | Lot lookup / Draft; **người** sửa/confirm — AI không tự confirm stock |
| 11–12 | QR / passport | Public passport allowlist; desktop ẩn danh nếu phone QR BLOCKED |
| 12–14 | Bốn nguyên lý | Archive (P12), IT/OT **simulated**, lineage/quality, zero-trust gateway — **GitOps = gap** |
| 14–15 | Nguồn mở + roadmap | LICENSE, GitHub, CHANGELOG, SPDX; R0 G11 / R1 Internet / R2 EPCIS — không overclaim |

## Q&A dự kiến (tradeoffs)

| Câu hỏi | Trả lời ngắn trung thực |
| --- | --- |
| Vì sao không multi-tenant chung DB? | Chủ quyền dữ liệu; mỗi DN một PostgreSQL; federation sự kiện |
| Liên thông Internet? | Hiện Docker nội bộ; **R1** TLS/public URL |
| GitOps? | Compose + CI; **không** Argo/Flux (KL-01) |
| OT production? | **Không** — `simulated:true` only |
| EPCIS 2.0? | Ánh xạ tài liệu; **chưa** tuân thủ |
| G09/G10/G11? | G09/G10 formal chưa ký; chủ dự án báo manual demo PASS, G11 thiếu biên bản từng bước nên chưa ký đóng. |
| AGPL network? | Source tại GitHub tag/commit = bản đang chạy |

## Cấm trên sân khấu

- Gọi OT simulated là production digital twin.
- Gọi Compose/CI là GitOps Done.
- Claim federation “đã chạy trên Internet”.
- Claim tuân thủ EPCIS 2.0.
- Fake BTC confirmation / submission receipt / “máy sạch người khác đã chạy” khi chưa có bằng chứng.
- Chỉnh SQL tay để “đẹp số” trong demo.

## Backup nếu live fail

1. Chiếu **video fallback** A→B→C đã ghi trước.
2. Chiếu evidence `documents/phase-plan/evidence/p13-t0*.md` + G12/G13.
3. Chạy `npm run test:e2e:abc` (offline topology/contract).
4. Gateway ping + OpenAPI + LICENSE + version `0.1.0` slide.
