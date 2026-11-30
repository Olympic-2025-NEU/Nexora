# Nexora — phase plan (lưu trữ Phase 00–13)

> **Trạng thái:** Phase 00–13 đã đóng. Thư mục này giữ contract, fixture, gate và evidence lịch sử. **Không** còn lộ trình thi công theo phase: không đợi gate phase trước, không giao task `Pxx-Tyy` mới, không tạo `*-PLAN.md` root. Việc mới đi theo [documents/plans/](../plans/), BRD/SRS và [README gốc](../../README.md).

Nội dung bên dưới mô tả kế hoạch đã dùng để hoàn thành MVP. Ô `[x]` / evidence đã ghi là bằng chứng quá khứ; đừng mở lại hàng đợi phase để “làm tiếp theo thứ tự”.

## Phạm vi và thứ tự ưu tiên

1. Điều kiện đề thi/thể lệ OLP 2026: mã nguồn mở hợp lệ, lõi DX-OS **headless** có Identity/SSO, API Gateway, dữ liệu cấu trúc/phi cấu trúc, Workflow; ít nhất một ứng dụng giao diện trong không gian H-P-D-I tầng 2. Plan chọn một DX-Lab workspace có bốn vùng H/P/D/I, triển khai riêng với ERP. Xem `../referents/OLP_2026_ALIGNMENT.md`.
2. Chương 6 proposal: M01, M02, M03, M04, AI01 và AC-01…AC-13. Chương 7 §7.12 là stack Nexora, nhưng không thể dùng ngoại lệ của proposal để bỏ yêu cầu bắt buộc của đề thi.
3. Ngoài MVP: finance/CRM/POS đầy đủ/sản xuất/BOM/QC nhiều bước/thu hồi đa cấp/SaaS nhiều doanh nghiệp chung DB. Các minh chứng dữ liệu/OT/GitOps ở Phase 12 chỉ phục vụ DX-OS, không biến Nexora thành ERP đầy đủ.

`../plans/` vẫn là plan tổng quan theo module. Thư mục này chia việc theo **thứ tự xây dựng và cổng nghiệm thu**. Không copy code, công nghệ hoặc dấu hoàn thành từ `D:\salesupport\Sales-support-AI-pilot\docs\plan-template`; template chỉ được dùng cho cách tổ chức tài liệu.

## Bắt đầu từ đâu

| Đọc theo thứ tự | Mục đích |
| --- | --- |
| [summary.md](./summary.md) | Bản đồ phase, đường găng và mốc Done |
| [evidence/G00.md](./evidence/G00.md) | Gate G00 — **CLOSED** theo owner waiver trên `phase-01`; T02 BTC vẫn mở |
| [../adr/README.md](../adr/README.md) | ADR D01–D08/D14/D15 đã có quyết định P00 và ranh giới test runtime; D09–D13 theo phase owner |
| [decision-log.md](./decision-log.md) | Các quyết định cần chốt bằng spike/ADR trước khi code phụ thuộc |
| [implementation-baseline.md](./implementation-baseline.md) | Lựa chọn mặc định, layout và quy ước thống nhất cho AI; đổi bằng ADR có kiểm chứng |
| [architecture.md](./architecture.md) | Ranh giới ba tầng, topology, các luồng quan trọng |
| [database.md](./database.md), [database-schema-v1.md](./database-schema-v1.md), [prisma-migration-spec.md](./prisma-migration-spec.md) | Bất biến dữ liệu, blueprint bảng, **Prisma Migrate (D03)** |
| [core-record-payloads-v1.md](./core-record-payloads-v1.md) | Schema JSON theo từng kind của Core Data API, source key và quyền ghi |
| [api-contracts.md](./api-contracts.md), [api-payloads-v1.md](./api-payloads-v1.md) | Route theo cụm chức năng, DTO, audit/reports, auth, lỗi |
| [event-contracts.md](./event-contracts.md), [event-payloads-v1.md](./event-payloads-v1.md), [workflow-spec-v1.md](./workflow-spec-v1.md) | Envelope/event v1, ACK, BPMN GoodsIssue và bridge Flowable |
| [deployment-spec-v1.md](./deployment-spec-v1.md), [ui-ai-spec-v1.md](./ui-ai-spec-v1.md), [security.md](./security.md) | Runtime/env/CI, H-P-D-I, XSS/CSRF/SQLi, RBAC |
| [../requirements/BRD.md](../requirements/BRD.md), [../requirements/SRS-UI-surfaces.md](../requirements/SRS-UI-surfaces.md), [../adr/0016-ui-surface-partitioning.md](../adr/0016-ui-surface-partitioning.md) | BRD/SRS UI surfaces; `/admin` ≠ catalog |
| [../requirements/BRD-product-catalog.md](../requirements/BRD-product-catalog.md), [../requirements/SRS-product-catalog.md](../requirements/SRS-product-catalog.md), [phase-06.5-catalog-business-upgrade.md](./phase-06.5-catalog-business-upgrade.md) | D17 catalog upgrade (variant/UOM/price); P065 trước P07 |
| [../referents/MVC_DDD_LAYERING.md](../referents/MVC_DDD_LAYERING.md), [../referents/PLATFORM_CAPABILITIES.md](../referents/PLATFORM_CAPABILITIES.md) | Thin Controller/Service/Model; CRUD/RBAC/Workflow/Queue/Audit/Reporting |
| [test-matrix.md](./test-matrix.md) | AC-01…AC-13, điều kiện đề thi và minh chứng phải lưu |
| [contest-scorecard.md](./contest-scorecard.md) | 50 điểm PoF và 50 điểm sản phẩm theo thể lệ, bằng chứng cho từng mục |
| [demo-fixtures.md](./demo-fixtures.md) | Dữ liệu A→B→C, số dư mong đợi và biến thể lỗi kiểm thử |
| [references.md](./references.md) | Nguồn tài liệu và chỗ cần xác minh phiên bản |
| [phase-00-baseline.md](./phase-00-baseline.md) → [phase-13-release.md](./phase-13-release.md) | Task chi tiết theo phase |

## Quy tắc (lưu trữ — không áp dụng cho việc mới)

- **Nhánh Git hiện tại:** `feature|fix|chore|docs/*` từ `develop` → PR `develop`. Chi tiết: `../../AGENTS.md` và `.cursor/rules/nexora-git-branch.mdc`. Nhánh `phase-XX` chỉ còn lịch sử.
- Task ID `Pxx-Tyy` và checklist trong file phase là **bằng chứng đã làm**, không phải backlog mở.
- Contract/schema/event trong thư mục này vẫn có thể được tham chiếu khi sửa code; đổi contract thì cập nhật kèm test/migration trong cùng PR sản phẩm.
- Mỗi instance A/B/C có app và dữ liệu riêng. Keycloak, gateway và storage có thể dùng cùng binary/image nhưng cấu hình và phạm vi tin cậy phải tách rõ; không cho truy cập DB xuyên instance.

## Prompt giao việc mới (sau phase)

Không giao theo `TASK_ID` phase. Mô tả mục tiêu sản phẩm / module plan / BRD-SRS và phạm vi PR; agent đọc `documents/plans/`, contracts cần thiết và codebase hiện tại — không dừng vì “phase trước chưa Done”.

## Danh mục phase

| Phase | Tên | Cổng kết thúc |
| --- | --- | --- |
| [00](./phase-00-baseline.md) | Baseline, giấy phép, quyết định và contract | Nguồn chân lý, ADR, test baseline rõ |
| [01](./phase-01-core-runtime.md) | Runtime lõi và cài đặt lại | Stack dev dựng từ source, health thật |
| [02](./phase-02-identity-gateway.md) | Identity, gateway, zero-trust edge | User/M2M/public routes tách và kiểm thử |
| [03](./phase-03-data-files.md) | PostgreSQL, transaction, tệp, audit | Giao dịch và file được bảo vệ, restore được |
| [04](./phase-04-workflow-events.md) | Flowable, idempotency, outbox, worker | BPMN thực thi; outbox không mất/trùng |
| [05](./phase-05-system-partner.md) | M01 System & Partner | AC-02 và kết nối đối tác có quyền |
| [06](./phase-06-catalog-inventory.md) | M02 Catalog & Inventory | Nền AC-03, tồn theo lô nhất quán; G06 CLOSED; hoàn tất AC-03 tại G07 |
| [06.5](./phase-06.5-catalog-business-upgrade.md) | M02 catalog business upgrade (D17 / SRS) | Variant/SKU/UOM/price/category; G06.5; **trước P07** |
| [07](./phase-07-trading.md) | M03 Trading & Distribution | AC-04/06/12, confirm một transaction; phụ thuộc G06.5 |
| [08](./phase-08-traceability.md) | M04 Traceability & Passport | Trace/QR/chính sách công bố chạy trên dữ liệu thật |
| [09](./phase-09-federation.md) | M04 Federation A/B/C | AC-05/07/09, retry/dedupe/discrepancy |
| [10](./phase-10-ai.md) | AI01 | AC-10/11, tool có quyền và draft-only |
| [11](./phase-11-dx-lab-ui.md) | Ứng dụng H-P-D-I và UI xuyên module | Một ứng dụng tầng 2 minh họa lõi, UX đủ demo |
| [12](./phase-12-operability.md) | Nguyên lý DX-OS, vận hành, an toàn | Minh chứng dữ liệu/IT-OT/lineage/GitOps/quan sát |
| [13](./phase-13-release.md) | E2E, hardening, nguồn mở, showcase | AC-01…13 và tiêu chí nguồn mở có bằng chứng, release tái lập |

**Sau G13 (sản phẩm, không mở lại hàng đợi phase):** [phase-14-invoice-public-trace.md](./phase-14-invoice-public-trace.md) — Trace hub deep-links + public invoice QR `/trace/{token}` + `lot_incident` inbox (`trace:incident:*`). Spec UI: [ui-trace-hub-spec-v1.md](./ui-trace-hub-spec-v1.md), [ui-public-invoice-trace-spec-v1.md](./ui-public-invoice-trace-spec-v1.md). Scenario: [`deploy/scenarios/trace-lot-ai.md`](../../deploy/scenarios/trace-lot-ai.md). Gate formal G14 còn mở.

Không có ước lượng giờ/ngày cố định trong plan: tốc độ phụ thuộc quyết định P00, tài nguyên máy và kết quả tích hợp. Theo dõi tiến độ bằng gate và bằng chứng thay vì tỷ lệ phần trăm tự khai.
