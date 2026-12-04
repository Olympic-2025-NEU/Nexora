# Kiến trúc Nexora

Nexora là **nền tảng mã nguồn mở truy xuất nguồn gốc liên doanh nghiệp**: mỗi doanh nghiệp self-host một instance với **một PostgreSQL riêng**; đối tác trao đổi sự kiện truy xuất qua API có xác thực đi qua **API Gateway**. Module quản lý sản phẩm, lô, kho và chứng từ (M02/M03) là nguồn sinh dữ liệu truy xuất — không định vị Nexora như “ERP đầy đủ”.

Ứng dụng nghiệp vụ Next.js (UI + API) theo Modular Monolith + DDD; lớp DX-OS headless cung cấp SSO, Gateway, dữ liệu cấu trúc/phi cấu trúc và Workflow qua API.

Ràng buộc cuộc thi: đề/thể lệ OLP 2026; phạm vi MVP Chương 6; stack Chương 7 §7.12. Chi tiết: `documents/referents/SOURCE_OF_TRUTH.md`. Tin cậy & giới hạn: `documents/guides/TRUST-AND-LIMITS.md`.

## Vì sao các thành phần lõi (SSO / Gateway)

| Thành phần | Vai trò | Lý do chọn (ADR / đề thi) |
| --- | --- | --- |
| **API Gateway (APISIX)** | Biên mạng duy nhất công khai; OIDC/JWT; rate limit; tách PG/Flowable/storage khỏi Internet | Đề thi bắt buộc Gateway; Zero-Trust tại biên |
| **Keycloak (SSO)** | Đăng nhập người dùng, role; nền tảng client M2M giữa instance | ADR 0004; phân quyền + federation trust |
| **PostgreSQL + Prisma** | OLTP một org/instance | ADR 0003; chủ quyền dữ liệu |
| **Flowable** | Phê duyệt phiếu xuất (BPMN) | ADR 0006 |
| **Cô lập instance (không multi-tenant chung DB)** | Một DN = một cài = một DB | Chủ quyền số; federation không share schema |

## Ánh xạ ba tầng DX-OS

```mermaid
flowchart TB
  subgraph t3 ["Tầng 3 — ứng dụng nghiệp vụ"]
    BizUI["Nexora business UI: Next.js"]
    BusinessAPI["Nexora API + contexts M01–M04, gồm Federation API"]
    Passport["Product Passport UI"]
  end
  subgraph t2 ["Tầng 2 — Operations Workspace H-P-D-I"]
    Human["H: công việc cá nhân và SSO"]
    Process["P: phê duyệt và giao nhận"]
    Data["D: lịch sử lô và dữ liệu truy xuất"]
    Intelligence["I: AI hỗ trợ tra cứu và tạo Draft"]
  end
  subgraph t1 ["Tầng 1 — lõi dịch vụ headless"]
    Gateway["API Gateway"]
    Identity["Keycloak / SSO"]
    CoreData["Core Data/File API — không UI"]
    Database[("PostgreSQL")]
    Storage["Object storage S3-compatible"]
    Workflow["Flowable / Workflow"]
  end
  BizUI --> Gateway
  Passport --> Gateway
  Human --> Gateway
  Process --> Gateway
  Data --> Gateway
  Intelligence --> Gateway
  Gateway --> Identity
  Gateway --> CoreData
  Gateway --> BusinessAPI
  CoreData --> Database
  CoreData --> Storage
  BusinessAPI --> Database
  BusinessAPI --> CoreData
  BusinessAPI --> Workflow
```

Core data/file API là runtime không UI. DX-Lab (`apps/dx-lab`) là frontend tầng 2 riêng, gom H/P/D/I; tầng 3 sở hữu transaction chứng từ/tồn. Core data không ghi tồn thay M03. `platform/` là port/adapter — không tự chứng minh toàn bộ PaaS. Trạng thái triển khai và gate: `README.md`, `known-limitations.md`, G11.

## Module MVP

| Mã | Trách nhiệm | Code |
| --- | --- | --- |
| Platform adapter | Access, audit, workflow port, outbox, files, persistence | `platform/` |
| M01 | Tổ chức, user, partner, connection | `contexts/system/` |
| M02 | Product, batch, warehouse, tồn | `contexts/catalog/`, `contexts/inventory/` |
| M03 | Nhập/xuất/chuyển/kiểm kê/bán theo lô | `contexts/trading/` |
| M04 | Trace events, QR, federation | `contexts/traceability/`, `contexts/federation/` |
| AI01 | Tra cứu, draft, cảnh báo rule-based | `services/ai/` |

Thứ tự phụ thuộc: xem `documents/plans/DEPENDENCIES.md`.

## Tech stack (Chương 7.12)

| Lớp | Công nghệ |
| --- | --- |
| UI | Next.js, React, TypeScript, Tailwind, shadcn/ui |
| Biên & định danh | API Gateway nguồn mở (sản phẩm chốt trong plan), Keycloak (OIDC), REST, HTTPS |
| Nghiệp vụ | Next.js Modular Monolith, DDD, PostgreSQL, **Prisma** |
| Quy trình & CI | Flowable, GitHub Actions, Docker Compose |
| Dữ liệu & hàng đợi | PostgreSQL, Redis, outbox DB-backed, object storage S3-compatible tự host cho demo |
| AI | Python, REST, LLM (tool-calling) |
| Quan sát | OpenAPI, Prometheus, Grafana |

## MVC ↔ DDD (không overcode)

| MVC | Chỗ đặt |
| --- | --- |
| Thin Controller | `app/api/v1/**/route.ts` |
| Service | `contexts/*/application` + `domain` |
| Model | `prisma/schema.prisma` + repository infrastructure |

Chi tiết: `documents/referents/MVC_DDD_LAYERING.md`. Capabilities: `documents/referents/PLATFORM_CAPABILITIES.md`.

## Luật kiến trúc

- `app/` không chứa rule nghiệp vụ; không gọi `prisma.*` từ route.
- `platform/` không biết tên chứng từ M02–M04; Prisma singleton ở `platform/persistence`.
- Context không import domain của nhau; wire ở `composition/`.
- Confirm chứng từ sở hữu movement: một `prisma.$transaction` ghi aggregate + tồn (qua port) + outbox + audit. GoodsIssue trừ tồn; PartnerTransfer/SaleRecord chỉ tham chiếu issue; ReceivingConfirmation cộng theo actual.
- Nhận federation message không đồng nghĩa đã nhận đủ hàng.
- AI chỉ Draft; người dùng Confirm.
- RBAC: `administrator` / `staff` / `approver` / `viewer`.
- Reporting = read-model `GET /api/v1/reports/*` + `GET /api/v1/audit-logs` — không BI.
- Bảo mật bắt buộc: XSS / CSRF / SQLi — `documents/phase-plan/security.md` §2.1.
- Không dùng mô hình SaaS `tenant_id` đa tổ chức trên một DB.

## PostgreSQL (một instance)

Schema: `platform`, `system`, `catalog`, `inventory`, `trading`, `traceability`, `federation`. Migration: Prisma Migrate (`documents/phase-plan/prisma-migration-spec.md`).

## Triển khai

Docker Compose triển khai business app, DX-Lab, core data/file API, API Gateway, PostgreSQL, Redis, Keycloak, object storage, Flowable (và AI khi bật). A/B/C là ba Compose project với DB riêng; federation hiện trên mạng Docker nội bộ (Internet = roadmap R1). P11-T01 đã smoke lõi headless khi UI/worker dừng; xem [bằng chứng](./documents/phase-plan/evidence/p11-t01.md). Gate G11 (rehearsal thủ công H-P-D-I) vẫn mở.

## Tài liệu liên quan

- `documents/referents/SOURCE_OF_TRUTH.md`
- `documents/referents/FOLDER_STRUCTURE.md`
- `documents/referents/CODING_RULES.md`
- `documents/referents/MVC_DDD_LAYERING.md`
- `documents/referents/PLATFORM_CAPABILITIES.md`
- `documents/referents/OLP_2026_ALIGNMENT.md`
- `documents/plans/*`
- `documents/phase-plan/README.md`
- `documents/phase-plan/prisma-migration-spec.md`
- Đề xuất: `documents/nexora/Nexora - NEU.OPUS5.5.md` (Ch6, Ch7)

## Scaffold lệch (không chuẩn)

Các context cũ kiểu `sales`, `finance`, `procurement`, `master-data` (nếu còn trong repo) không khớp Chương 6. Khi implement, thay bằng cấu trúc đích ở trên; không mở rộng scaffold lệch.
