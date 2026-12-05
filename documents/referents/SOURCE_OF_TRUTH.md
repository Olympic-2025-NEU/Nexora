# Nguồn chân lý Nexora

Thứ tự ưu tiên khi tài liệu mâu thuẫn:

1. **Đề thi và thể lệ OLP PMNM 2026** — điều kiện dự thi và các dịch vụ lõi DX-OS bắt buộc. Bảng 7 lớp công nghệ trong đề thi là ví dụ tham chiếu, không phải danh sách sản phẩm bắt buộc.
2. **Chương 6** — phạm vi MVP và module chức năng (M01, M02, M03, M04, AI01).
3. **Chương 7 §7.12** — tech stack đề xuất cho Nexora, với điều kiện đáp ứng mục 1.
4. **Plan module** trong `documents/plans/` — định hướng triển khai từng module.
5. **Phase plan** trong `documents/phase-plan/` — task/gate thực thi chi tiết, chịu ràng buộc bởi các mục trên.
6. **Requirements appendix** trong `documents/requirements/` — BRD + SRS UI surfaces (ADR 0016); không mở rộng ngoài Chương 6.
7. **Referents** trong `documents/referents/` — luật cấu trúc, coding, glossary và đối chiếu đề thi.
8. **ARCHITECTURE.md** — bản tóm kiến trúc cho Agent và DevOps.
9. Các chương còn lại của đề xuất — bối cảnh, tầm nhìn dài hạn; không mở rộng phạm vi MVP.

Đề xuất gốc: `documents/nexora/Nexora - NEU.OPUS5.5.md`.

## Quyết định cốt lõi

| Chủ đề | Quyết định |
| --- | --- |
| Phân phối | Open-source, self-hosted |
| Giấy phép dự án | GNU AGPL v3 only (`AGPL-3.0-only`); toàn văn ở `LICENSE` |
| Tenant | Một instance = một doanh nghiệp = một PostgreSQL |
| Liên thông | Federation API giữa các instance, không DB chung |
| Ứng dụng nghiệp vụ | Next.js Modular Monolith + DDD; UI và API của Nexora ở tầng ứng dụng |
| Lõi DX-OS | Headless, cung cấp dịch vụ cho ứng dụng qua API; plan yêu cầu core data/file API không UI và DX-Lab tầng 2 tách runtime khỏi ERP |
| API Gateway | Năng lực bắt buộc của lõi; không hoãn chỉ vì đã có Next.js + Keycloak |
| Frontend | React, TypeScript, Tailwind (App Router) |
| Định danh | Keycloak (OIDC/SSO) |
| Workflow | Flowable (một quy trình phê duyệt mẫu trong MVP) |
| Dữ liệu | PostgreSQL; Redis; object storage tương thích S3 (ưu tiên tự host cho bản demo) |
| Persistence (D03) | **Prisma Client + Prisma Migrate — chốt 2026-11-17** (một stack; không Drizzle/`pg` Pool; ADR `pg` trên phase-00 superseded) |
| Layering | MVC map trên DDD: Thin Controller / Application+Domain / Prisma Repository — `MVC_DDD_LAYERING.md` |
| Platform caps | CRUD pattern, RBAC 4 vai, Workflow+Flowable, Outbox queue, Audit, Reporting read-model — `PLATFORM_CAPABILITIES.md` |
| AI | Python/LLM gọi tool qua API nghiệp vụ đã phân quyền |
| UI surfaces (D16) | `/admin` = hệ thống (org/members); `/partners`; `/catalog`; `/inventory`; `/trading` `/trace` theo phase — `requirements/SRS-UI-surfaces.md` |

## Phạm vi MVP (tóm tắt Chương 6)

Trong MVP: System & Partner, Product & Inventory, Trading & Distribution, Traceability & Federation, AI Support cơ bản.

Ngoài MVP: kế toán, CRM, POS đầy đủ, sản xuất, QC nhiều bước, thu hồi đa cấp, Workflow Builder tổng quát, SaaS multi-tenant tập trung.

## Scaffold cũ không còn chuẩn

Thư mục `contexts/finance`, `contexts/procurement`, `contexts/master-data` (nếu còn) là scaffold lệch Chương 6. Không phát triển tiếp làm bằng chứng MVP. `contexts/sales` chỉ dùng cho bán theo lô / public invoice trace (không phải POS đầy đủ). Cấu trúc đích nằm ở `FOLDER_STRUCTURE.md`.

## Trạng thái runtime (2026-12-05)

Các quyết định kiến trúc ở trên **đã được triển khai** trong Compose demo và mã ứng dụng (chi tiết nhãn ✅/🟡/🧭: [`OLP_2026_ALIGNMENT.md`](./OLP_2026_ALIGNMENT.md), [`README.md`](../../README.md)):

| Thành phần | Hiện trạng |
| --- | --- |
| Keycloak, APISIX, PostgreSQL, SeaweedFS, Flowable, Redis, ClamAV | Chạy qua `deploy/compose.yml` (instance A/B/C) |
| Core Data / File APIs (headless) | `services/core-data/` qua gateway |
| `platform/` | Adapters runtime (identity, workflow, outbox, audit, files, …) — không còn chỉ là contract mẫu |
| Tier 2 DX-Lab H-P-D-I | `apps/dx-lab/` — UI + smoke; G11 rehearsal thủ công còn mở |
| Tier 3 M01–M04 + AI01 | `contexts/` + `app/` |
| Federation | Docker nội bộ; Internet/public domain = roadmap R1 |
| Product semver | `package.json` `0.1.0` → tag contest dự kiến `v0.1.0` (owner cắt sau merge `main`) |

Khi mô tả khả năng đã triển khai: ưu tiên README status table + `known-limitations.md`; không claim GitOps Done, OT thật, EPCIS compliant, hay liên thông Internet.
