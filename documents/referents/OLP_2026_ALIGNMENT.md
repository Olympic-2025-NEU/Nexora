# Đối chiếu Nexora với OLP PMNM 2026

> **Cập nhật 2026-12-05 (contest alignment):** bảng Claim ↔ Evidence phản ánh Compose/runtime hiện tại. Định vị sản phẩm: nền tảng truy xuất liên doanh nghiệp + Private DB + sự kiện có xác thực — không dẫn bằng “hệ thống ERP”. Chi tiết: [`README.md`](../../README.md), [`ROADMAP.md`](../../ROADMAP.md).

## Nguồn và cách đọc

- Đề thi: `Đề thi phần mềm nguồn mở - OLP 2026.pdf`, mục 2–4 và 5–6.
- Hướng dẫn: `Quick-guide-to-DXOS.pdf`, mục 1–3.
- Thể lệ: `Thể lệ cuộc thi phần mềm nguồn mở - OLP 2026.pdf`, trang 1–3.
- Proposal: `documents/nexora/Nexora - NEU.OPUS5.5.md`, Chương 6 và Chương 7.
- PDF đề/thể lệ nằm thư mục cha workspace (không commit trong repo). Nếu BTC cập nhật bản chính thức, sửa file này theo nguồn mới.

Điều kiện bắt buộc trong đề/thể lệ có ưu tiên cao hơn plan nội bộ. Bảng **bảy lớp công nghệ** trong đề thi là **ví dụ tham chiếu** — Next.js/React thay Nuxt/Vue và SeaweedFS thay MinIO **không** sai công nghệ.

## Bốn nguyên lý đề thi

| Nguyên lý | Nhãn | Bằng chứng / ghi chú | Roadmap |
| --- | --- | --- | --- |
| (i) Tách vòng đời / tốc độ dữ liệu | 🟡 Một phần | OLTP PostgreSQL + archive export/checksum (`workers/archive-export.ts`); **không** lakehouse | R7 |
| (ii) Hội tụ IT–OT | 🟡 Một phần | `POST /api/v1/ot/readings` **simulated** gắn lot (KL-04) | R6 |
| (iii) Quản trị dữ liệu / phả hệ / chất lượng | 🟡→✅ một phần vững | `trace_event`, verification states, quality; Passport policy | R2 (EPCIS) |
| (iv) Zero-Trust + GitOps | 🟡 / 🧭 | Gateway OIDC + ClamAV fail-closed ✅; **GitOps controller Not Done** (KL-01) | R8 |

**Đa thuê ước vs cô lập instance:** đề có thể nhắc multi-tenancy; Nexora **chủ động** chọn một doanh nghiệp = một instance = một PostgreSQL (chủ quyền dữ liệu), liên thông bằng federation — không dùng chung DB đa tổ chức.

## Claim ↔ Evidence (đề mục 3 — DX-OS Open-Core)

| Yêu cầu đề | Nhãn | Bằng chứng trong repo |
| --- | --- | --- |
| Tầng 1 headless: Identity/SSO | ✅ Đã có | Keycloak trong `deploy/compose.yml`; `deploy/keycloak/`; OIDC qua APISIX |
| Tầng 1: API Gateway | ✅ Đã có | Apache APISIX (`deploy/apisix/`, routes render); biên OIDC |
| Tầng 1: Dữ liệu cấu trúc | ✅ Đã có | PostgreSQL + Prisma (`prisma/schema.prisma`, migrations); Core Data API `services/core-data/` |
| Tầng 1: Dữ liệu phi cấu trúc / tệp | ✅ Đã có | SeaweedFS S3 + file APIs qua gateway; ClamAV fail-closed |
| Tầng 1: Workflow | ✅ Đã có | Flowable OSS + BPMN `goods-issue-approval`; `platform/workflow/` |
| Tầng 1 không UI Nexora | ✅ Đã có | Lõi chạy headless; UI nằm Tier 2/3 |
| Tầng 2 ≥1 ứng dụng H-P-D-I | 🟡 Một phần | `apps/dx-lab/` bốn không gian; smoke HTTP; **G11 rehearsal thủ công còn mở** |
| Tầng 3 nghiệp vụ minh họa | ✅ / 🟡 | M01–M04 + AI01 trong `contexts/` + `app/`; G09/G10 chưa ký chính thức |

## Claim ↔ Evidence (ràng buộc đã chốt)

| Ràng buộc | Quyết định cho Nexora | Hiện trạng repo |
| --- | --- | --- |
| Phần mềm nguồn mở | `AGPL-3.0-only` | `LICENSE`, `NOTICE`, `package.json`; `npm run check:spdx` / `check:licenses`; repo public [Olympic-NEU/Nexora](https://github.com/Olympic-NEU/Nexora) |
| Release PoF-3 | Tag semver `v0.1.0` + source archive | **Published** 2026-12-05: [v0.1.0](https://github.com/Olympic-NEU/Nexora/releases/tag/v0.1.0) (`ad7cb02`); GitHub Source code tar.gz; custom `prep:release-archive` asset optional |
| Lõi DX-OS headless | SSO + Gateway + data + Workflow qua API | Compose stack chạy được; `platform/` adapters thật + services core-data |
| API Gateway | APISIX (OSS) | Đã cấu hình routes/OIDC |
| Workflow | Flowable phê duyệt phiếu xuất | Process definition + bridge |
| Dữ liệu | 1 org / 1 PostgreSQL / instance; S3 tự host | Compose A/B/C; SeaweedFS; migrations đầy đủ |
| Ứng dụng minh họa H-P-D-I | DX-Lab Operations Workspace | UI + smoke; G11 mở |
| Nghiệp vụ MVP | M01–M04, AI01; demo A→B→C DB riêng | Contexts + demo scripts; federation Docker nội bộ |
| AI | Tra cứu + Draft HITL | `services/ai/` + DX-Lab `/assistant`; G10 unsigned |
| Liên thông Internet | Roadmap R1 | Hiện chỉ Docker nội bộ — **không claim public domain** |

## Claim ↔ Evidence (thể lệ PoF + sản phẩm)

Chi tiết task/gate: [`../phase-plan/contest-scorecard.md`](../phase-plan/contest-scorecard.md). Checklist nộp: [`../submission/checklist.md`](../submission/checklist.md).

| Mục | Max | Nhãn | Evidence / khoảng trống |
| --- | ---: | --- | --- |
| PoF-1 SCM Internet | 5 | ✅ | Repo public + Issues + web viewer |
| PoF-2 Giấy phép OSI | 10 | ✅ / 🟡 | LICENSE + SPDX + NOTICE; inventory lúc tag |
| PoF-3 Release | 5 | ✅ | [v0.1.0](https://github.com/Olympic-NEU/Nexora/releases/tag/v0.1.0) published 2026-12-05T09:45:35Z |
| PoF-4 Build từ source | 10 | 🟡 | README + deploy; tag `v0.1.0` cloneable; AC-13 second-person pending (KL-08) |
| PoF-5 Thư viện / bundling | 10 | ✅ | lockfile; không vendor/patch dependency; `check:licenses` |
| PoF-6 Tài liệu / giao tiếp | 10 | ✅ | README, CHANGELOG, Issues |
| SP-7 Nguyên gốc | 10 | 🟡→✅ | Private DB + federation actual≠sent; ADR |
| SP-8 Hoàn thiện | 10 | 🟡 / owner PASS | [Chủ dự án xác nhận kiểm tra thủ công PASS](../phase-plan/evidence/owner-manual-demo-2026-12-05.md); G09/G10 unsigned, G11 chi tiết chưa ký |
| SP-9 Thân thiện | 10 | 🟡 / owner PASS | [Chủ dự án xác nhận kiểm tra thủ công PASS](../phase-plan/evidence/owner-manual-demo-2026-12-05.md); chưa ghi thiết bị, bước riêng, ảnh/log |
| SP-10 Bền vững | 10 | ✅ / 🟡 | ARCHITECTURE, ADR, runbook, CI, release `v0.1.0` |
| SP-11 Showcase | 10 | 🟡 | [`../demo/runbook.md`](../demo/runbook.md); video fallback; không Internet URL |

## Chênh lệch / lưu ý trình bày

1. **Gateway bắt buộc** — đã chọn APISIX; proposal PDF lịch sử từng cho phép chỉ Next.js+Keycloak — khi trình bày lấy ADR/Compose hiện tại làm SoT.
2. **Lõi headless vs Next.js** — phân biệt Tier 1 (Keycloak/APISIX/core-data/Flowable/SeaweedFS) với Tier 2 DX-Lab và Tier 3 ERP UI.
3. **Bốn nguyên lý** — minh chứng ở độ sâu D11/G12; **không** tuyên bố lakehouse, OT production, hay GitOps Done.
4. **Scaffold ngoài MVP** (`finance`, `procurement`, `master-data`, …) không dùng làm bằng chứng M01–M04.
5. **Hạn nộp:** đề thi từng ghi `06/12/2025`; thể lệ mùa 2026 ghi chấm 7–9/12/2026. **Owner xác nhận với BTC** — không tự chọn ngày.

## Việc còn mở (owner / vận hành — không bịa đã xong)

| Việc | Owner | Ghi chú |
| --- | --- | --- |
| Annotated tag `v0.1.0` + GitHub Release | Done | https://github.com/Olympic-NEU/Nexora/releases/tag/v0.1.0 — optional: upload custom `.tar.gz`+sha256 |
| AC-13 second-person clean install from tag | Peer / lead | KL-08 — tag đã có, có thể chạy peer |
| Đóng G11 rehearsal (đa actor, A→B→C browser, QR) | Demo lead | R0 |
| BTC deadline / kênh nộp / receipt | Contest lead | Checklist §A |
| Liên thông Internet (TLS, public URL) | Roadmap R1 | Ngoài phạm vi đợt này |

Không đánh dấu AC/gate đã hoàn thành chỉ dựa trên README, folder trống, interface TypeScript hoặc health `ok` tĩnh.
