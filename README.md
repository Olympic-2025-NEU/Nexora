# Nexora

**Nền tảng mã nguồn mở giúp các doanh nghiệp trong cùng chuỗi cung ứng truy xuất nguồn gốc hàng hóa liên doanh nghiệp.** Mỗi doanh nghiệp tự vận hành (self-hosted) và giữ cơ sở dữ liệu riêng; đối tác trao đổi sự kiện truy xuất với nhau qua API có xác thực, đi qua API Gateway. Phần quản lý sản phẩm, lô, kho và chứng từ là nguồn sinh ra dữ liệu truy xuất.

Hai điểm khác biệt:

1. **Private Database** — dữ liệu của doanh nghiệp nào do doanh nghiệp đó giữ (một instance = một PostgreSQL).
2. **Inter-enterprise** — liên thông truy xuất bằng sự kiện có xác thực, không dùng chung database.

Mô hình sự kiện trả lời năm câu hỏi: Ai, Cái gì, Ở đâu, Khi nào, Tại sao. Ánh xạ sang GS1 EPCIS 2.0 nằm trong lộ trình (xem [`ROADMAP.md`](./ROADMAP.md) và [`documents/guides/EVENT-MODEL-AND-EPCIS.md`](./documents/guides/EVENT-MODEL-AND-EPCIS.md)) — **chưa tuyên bố tuân thủ EPCIS 2.0**.

Kho mã: [https://github.com/Olympic-NEU/Nexora](https://github.com/Olympic-NEU/Nexora) · Giấy phép **AGPL-3.0-only**.

## Vì sao Nexora

| Vấn đề | Cách Nexora tiếp cận |
| --- | --- |
| Dữ liệu lô phân tán giữa nhiều doanh nghiệp | Mỗi tổ chức một instance; liên thông bằng sự kiện có xác thực |
| Truy xuất tách rời nghiệp vụ hàng ngày | Sự kiện truy xuất phát sinh khi confirm chứng từ (nhập/xuất/chuyển/nhận/bán theo lô) |
| Phụ thuộc SaaS / giao DB cho bên thứ ba | Open-source, self-hosted; không bắt giao database |
| Thiếu dấu vết trách nhiệm | Audit append-only (theo vai trò runtime), outbox, trạng thái chứng từ chỉ đổi qua hành động |

Ngách mục tiêu và giá trị theo vai trò: [`documents/guides/VALUE-AND-MARKET.md`](./documents/guides/VALUE-AND-MARKET.md).

## Kịch bản A → B → C

Ba instance độc lập (Compose project + PostgreSQL riêng), liên thông qua Federation API trên **mạng Docker nội bộ** (liên thông Internet công khai là lộ trình R1):

1. **A (đầu chuỗi / cung cấp)** — tạo sản phẩm/lô, xuất hàng cho B  
2. **B (phân phối)** — nhận hàng (Receiving Confirmation), xuất một phần cho C  
3. **C (bán lẻ / nhập khẩu)** — nhận hàng, ghi nhận bán theo lô, phát hành QR / Product Passport  

Nhận message kỹ thuật ≠ đã nhận đủ hàng. Chi tiết demo: [`documents/guides/DEMO-SCRIPT.md`](./documents/guides/DEMO-SCRIPT.md).

## Kiến trúc ngắn (DX-OS)

| Tầng | Vai trò trong Nexora |
| --- | --- |
| **Tầng 1 — lõi headless** | **API Gateway (APISIX)** biên mạng + OIDC; **Keycloak (SSO)**; **Core Data/File** (metadata/tệp); **PostgreSQL** + object storage; **Flowable (Workflow)** phê duyệt phiếu xuất |
| **Tầng 2 — H-P-D-I** | **DX-Lab** Operations Workspace: Human / Process / Data / Intelligence — gọi lõi qua gateway, không nối DB trực tiếp |
| **Tầng 3 — nghiệp vụ** | UI + API Next.js (M01–M04, AI01): sản phẩm/lô/kho/chứng từ/truy xuất — sở hữu transaction tồn và chứng từ |

**Vì sao cô lập theo instance (không multi-tenant chung DB):** chủ quyền dữ liệu từng doanh nghiệp; federation không yêu cầu share schema. Khác mô hình “nhiều đơn vị trên một DB” của một số đề bài đa thuê ước.

Chi tiết: [`ARCHITECTURE.md`](./ARCHITECTURE.md).

## Trạng thái & giới hạn (nhãn thống nhất)

| Năng lực | Nhãn | Ghi chú ngắn |
| --- | --- | --- |
| Self-hosted, 1 org / 1 PostgreSQL | ✅ Đã có | Compose A/B/C |
| Federation sự kiện + OIDC M2M | ✅ Đã có | Chạy trên Docker nội bộ |
| Liên thông qua Internet / public domain | 🧭 Roadmap R1 | Chưa claim “đã chạy trên Internet” |
| Trace / QR / Passport (policy allowlist) | 🟡 Một phần | API+UI có; rehearsal QR điện thoại còn mở (G11) |
| DX-Lab H-P-D-I | 🟡 Một phần | UI + smoke HTTP phủ 4 vùng; **G11 rehearsal thủ công còn mở** |
| Chống sửa qua API / vai trò ứng dụng | ✅ Đã có | Trigger immutability, audit INSERT-only runtime |
| Neo hash ngoài DB / chống DBA owner | 🧭 Roadmap R3–R5 | Xem TRUST-AND-LIMITS |
| Ánh xạ / export GS1 EPCIS 2.0 | 🧭 Roadmap R2 | Tài liệu ánh xạ; chưa tuân thủ |
| GitOps controller (Argo/Flux) | 🧭 Roadmap R8 | Compose + CI ≠ GitOps (KL-01) |
| Cảm biến OT thật | ⛔ / 🟡 | Chỉ **simulated** `ot_reading` (KL-04) |

Giới hạn và cơ chế tin cậy đầy đủ: [`documents/guides/TRUST-AND-LIMITS.md`](./documents/guides/TRUST-AND-LIMITS.md) · [`documents/phase-plan/evidence/known-limitations.md`](./documents/phase-plan/evidence/known-limitations.md).

## Roadmap (tóm tắt)

| ID | Hạng mục | Nhóm |
| --- | --- | --- |
| R0 | Đóng G11 rehearsal (đa actor, A→B→C browser, QR điện thoại) | Gần |
| R1 | Liên thông Internet (TLS, URL công khai giữa instance) | Tiếp theo |
| R2 | Ánh xạ & export/import EPCIS 2.0 | Gần (docs) / tiếp theo (code) |
| R3–R5 | Neo hash ngoài DB, chữ ký doanh nghiệp, WORM/DBA hardening | Tiếp theo → Sau |
| R6–R8 | OT sâu hơn, vòng đời dữ liệu, Zero-Trust+GitOps | Đối chiếu known-limitations |
| R9–R10 | Cộng đồng / pilot nông sản xuất khẩu | Gần–Sau |

Chi tiết: [`ROADMAP.md`](./ROADMAP.md).

## Module nghiệp vụ (MVP)

| Mã | Nội dung |
| --- | --- |
| Platform | SSO, Gateway, core data/file, Workflow; quyền, audit, outbox |
| M01 | Hồ sơ doanh nghiệp, user, đối tác, kết nối instance |
| M02 | Sản phẩm, SKU/barcode, lô, kho, tồn |
| M03 | Nhập/xuất/chuyển/nhận/kiểm kê/bán theo lô (+ phê duyệt Flowable cho phiếu xuất) |
| M04 | Sự kiện truy xuất, QR/Passport, federation exchange/ack |
| AI01 | Tra cứu, Draft chứng từ (người xác nhận) |

Phụ thuộc: [`documents/plans/DEPENDENCIES.md`](./documents/plans/DEPENDENCIES.md).

## Tech stack

| Lớp | Công nghệ | Vì sao (ADR / bằng chứng) |
| --- | --- | --- |
| UI / API nghiệp vụ | Next.js, React, TypeScript | Modular Monolith + DDD; ứng dụng tầng 3 |
| Biên & định danh | APISIX, Keycloak (OIDC) | Gateway bắt buộc đề thi; SSO + nền M2M — ADR 0004 |
| Dữ liệu | PostgreSQL, **Prisma** | Một DB/instance; ADR 0003 |
| Workflow | Flowable OSS | Phê duyệt goods-issue; ADR 0006 |
| Hàng đợi & tệp | Redis, SeaweedFS (S3) | Outbox + object storage tự host |
| CI / deploy demo | GitHub Actions, Docker Compose | Build/test; không thay GitOps controller |
| AI | Python adapter + LLM tool-calling | Draft-only; ADR 0009 |

## Cấu trúc thư mục (tóm tắt)

```text
nexora/
  apps/dx-lab/     # H-P-D-I (tầng 2)
  app/             # UI + API adapters (tầng 3)
  platform/        # Ports/adapters dùng chung
  contexts/        # M01–M04
  services/        # core-data, ai
  prisma/          # Schema + migrations
  deploy/          # Compose, instances A/B/C, gateway
  documents/       # Referents, plans, guides, phase-plan (lưu trữ)
  contracts/       # OpenAPI, events
```

Chi tiết: [`documents/referents/FOLDER_STRUCTURE.md`](./documents/referents/FOLDER_STRUCTURE.md).

## Bắt đầu nhanh (clean install)

Máy/VM không cần secret của tác giả; Compose dùng project name độc lập. Chi tiết: [`deploy/README.md`](./deploy/README.md).

**Yêu cầu:** Node.js 22+ (LTS tương thích Next 16), `npm ci`, Docker Engine + Compose v2; RAM trống ≥ **8 GiB** (một instance) / ≥ **12 GiB** (A+B+C); ổ đĩa ≥ **20 GiB**.

> **Release:** bản nộp dùng tag **[`v0.1.0`](https://github.com/Olympic-NEU/Nexora/releases/tag/v0.1.0)** (semver trong `package.json`, published 2026-12-05). Không dùng nhánh phase lịch sử làm nguồn chân lý nộp bài. Source code (tar.gz/zip) lấy từ trang Release / `git clone --branch v0.1.0`.

### Linux / macOS

```bash
git clone --branch v0.1.0 https://github.com/Olympic-NEU/Nexora.git Nexora-clean
cd Nexora-clean   # thư mục chứa package.json (layout repo hiện tại)
npm ci
bash deploy/scripts/bootstrap.sh a
docker compose -f deploy/compose.yml --env-file deploy/instances/a.env -p nexora-a --profile apps config -q
docker compose -f deploy/compose.yml --env-file deploy/instances/a.env -p nexora-a --profile apps up -d --build
bash deploy/scripts/smoke.sh a nexora-a
```

### Windows (PowerShell)

```powershell
git clone --branch v0.1.0 https://github.com/Olympic-NEU/Nexora.git Nexora-clean
cd Nexora-clean
npm ci
./deploy/scripts/bootstrap.ps1 a
docker compose -f deploy/compose.yml --env-file deploy/instances/a.env -p nexora-a --profile apps config -q
docker compose -f deploy/compose.yml --env-file deploy/instances/a.env -p nexora-a --profile apps up -d --build
bash deploy/scripts/smoke.sh a nexora-a   # Git Bash / WSL
```

`bootstrap` tạo `deploy/instances/a.env` từ example và điền `CHANGE_ME_*`. Không commit `.env`.

| Lệnh | Việc |
| --- | --- |
| `npm ci` | Cài đúng lockfile |
| `npm run lint` / `typecheck` / `test` | Gate chất lượng |
| `npm run check:spdx` / `check:licenses` | SPDX + inventory phụ thuộc |

## Tài liệu

| Tài liệu | Mục đích |
| --- | --- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Kiến trúc & lý do stack |
| [ROADMAP.md](./ROADMAP.md) | Lộ trình R0–R10 |
| [TRUST-AND-LIMITS](./documents/guides/TRUST-AND-LIMITS.md) | Tin cậy & giới hạn chống giả mạo |
| [EVENT-MODEL-AND-EPCIS](./documents/guides/EVENT-MODEL-AND-EPCIS.md) | Mô hình sự kiện & ánh xạ EPCIS |
| [VALUE-AND-MARKET](./documents/guides/VALUE-AND-MARKET.md) | Giá trị / thị trường ngách |
| [DEMO-SCRIPT](./documents/guides/DEMO-SCRIPT.md) | Kịch bản trình diễn |
| [NEXORA-PRODUCT-AND-CONNECT-GUIDE](./documents/guides/NEXORA-PRODUCT-AND-CONNECT-GUIDE.md) | Hướng dẫn sản phẩm & liên kết A↔B |
| [OLP_2026_ALIGNMENT](./documents/referents/OLP_2026_ALIGNMENT.md) | Đối chiếu đề thi + bốn nguyên lý |
| [ACCEPTANCE_MVP](./documents/referents/ACCEPTANCE_MVP.md) | AC-01…AC-13 |
| [Demo 15p runbook](./documents/demo/runbook.md) | Timeline chung kết + video fallback |
| [Release v0.1.0](./documents/submission/RELEASE-v0.1.0.md) | Bản phát hành và cách kiểm tra mã nguồn |
| [CHANGELOG.md](./CHANGELOG.md) | Lịch sử thay đổi |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Cách đóng góp và mở pull request |
| [SECURITY.md](./SECURITY.md) | Cách báo cáo lỗ hổng riêng tư |
| [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) | Quy tắc trao đổi trong cộng đồng |
| [Issues](https://github.com/Olympic-NEU/Nexora/issues) | Bug tracker |

## Giấy phép

**GNU Affero General Public License v3.0 only** (`AGPL-3.0-only`): [`LICENSE`](./LICENSE), [`NOTICE`](./NOTICE). `package.json` có `"license": "AGPL-3.0-only"`. Trường `"private": true` chỉ ngăn publish npm — **không** mô tả quyền truy cập kho Git (kho dự thi là public trên GitHub).

**Source offer (AGPL network use):** mã nguồn tương ứng phiên bản đang chạy tại [https://github.com/Olympic-NEU/Nexora](https://github.com/Olympic-NEU/Nexora) (tag/commit trùng bản deploy), kèm `LICENSE`, `NOTICE`, và inventory SPDX/npm trong `documents/phase-plan/evidence/`.

## Phụ lục nội bộ

Hồ sơ Phase 00–13 (evidence/gate): [`documents/phase-plan/README.md`](./documents/phase-plan/README.md). Hướng dẫn Agent: [`AGENTS.md`](./AGENTS.md).
