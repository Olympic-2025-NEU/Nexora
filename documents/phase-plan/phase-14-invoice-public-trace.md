# Phase 14 — Trace Hub UX + Public Invoice QR & Lot Incidents

**Trạng thái:** T01–T10 **shipped MVP** (2026-11-30); **G14 / T11** còn mở (AC BRD formal + `evidence/G14.md`). Evidence ClamAV/core-data = follow-up.

**Mục tiêu:** (1) Tối ưu hub Trace ERP với lối vào theo sản phẩm / chứng từ / đơn POS — engine vẫn **theo lô**. (2) Ship Public Invoice Trace Portal cho khách lẻ quét QR hóa đơn, báo sự cố theo dòng lô; DN tiếp nhận, điều tra, quarantine/recall phản ánh lại portal. **Phụ thuộc:** G08 (lot passport), ADR 0019 (`OrderTraceToken` mint), G07 trading/sales fulfill, BRD-Trace. **AC:** BRD-Trace §5 + hub deep-link smoke. **Unblock:** CSKH/QA đóng vòng phản hồi chất lượng bán lẻ.

**UI surfaces (ADR 0016):** ERP hub vẫn `/trace/*` (auth). Public invoice portal = `/trace/{token}` (anonymous). Lot passport giữ `/passport/{token}` (P08) — **không** gộp token.

**Phân biệt entity:**

| Khái niệm | Scope | Phase |
| --- | --- | --- |
| `traceability.qr_token` + passport | Một lô | P08 |
| `sales.order_trace_token` + `/trace/{token}` | Một hóa đơn/đơn fulfilled | P14 |
| `QualityIssue` (ops rules) | Nội bộ projector/detector | P12 |
| `lot_incident` (+ evidence) | Báo cáo khách từ invoice QR | P14 |

---

## Track A — Hub Trace ERP

### P14-T01 — Hub query contract & deep-link

- [x] Chuẩn hóa URL `/trace?batchId=&documentId=&direction=backward|forward`; prefill form backward/forward hiện có; giữ banner lag worker (`GET /api/v1/trace/status`). Spec: [ui-trace-hub-spec-v1.md](ui-trace-hub-spec-v1.md).
- [x] Invalid UUID / thiếu quyền `trace:read` fail closed; không tự suy batch từ document khi nhiều lô.
- **Đầu ra:** hub đọc query string; **kiểm chứng:** deep-link mở đúng graph/direction.

### P14-T02 — Product → lot picker

- [x] Section chọn sản phẩm → danh sách batch (localCode, qualityStatus, expiresOn, tồn visible nếu có quyền) → chọn một lô → mở graph.
- [x] Cấm “trace cả product” thành một cây không chọn lô; cùng lot code khác issuer vẫn tách.
- **Đầu ra:** lot picker trên `/trace`; **kiểm chứng:** chọn SP có ≥2 lô bắt buộc chọn batch trước khi gọi backward/forward.

### P14-T03 — Document entry points (receiving / receipt / issue)

- [x] Nút *Truy xuất nguồn gốc* trên chi tiết Receiving, Receipt, Issue (đã confirm) → `/trace?batchId={line.batchId}&documentId={document.id}&direction=…`.
- [x] Dùng API đã có `GET /lots/{id}/trace/backward?documentId=`; multi-lot document liệt kê từng dòng lô rồi điều hướng.
- **Đầu ra:** deep-link từ chứng từ M03; **kiểm chứng:** graph thu hẹp theo `documentId`, gap allocation vẫn tường minh.

### P14-T04 — POS / sales order entry + AI deep-link

- [x] Trên order detail: danh sách `sales_order_line_lot` → *Truy xuất*; giữ mint/reissue QR (`POST …/trace/reissue`).
- [x] `/assistant`: khi answered có `batchId`, thêm link *Xem trên Trace* → `/trace?batchId=`. Không ship AiPanel trên lot/doc (R8 vẫn hoãn).
- **Đầu ra:** order → lô → hub trong ≤2 click; **kiểm chứng:** staff điều tra đơn fulfilled lot-managed không cần copy UUID tay.

---

## Track B — Public Invoice QR & Incidents

### P14-T05 — Public read API (invoice token)

- [x] `GET /api/v1/public/orders/trace/{token}` + APISIX `public-invoice-trace-v1`; snapshot allowlist + live safetyStatus.
- [x] Revoked/unknown → 404; không lộ giá/tồn/số đơn đầy đủ. OpenAPI synced.
- **Đầu ra:** public JSON; **kiểm chứng:** `npm run test:sales:public-trace`.

### P14-T06 — Public UI `/trace/[token]`

- [x] Mobile-first portal + banner RECALLED + form báo cáo theo dòng lô (+ file evidence).
- [x] API `Cache-Control: no-store`; client-fetch dưới Cache Components.
- **Đầu ra:** portal khách; **kiểm chứng:** quét QR sau fulfill.

### P14-T07 — Incident submit (public)

- [x] `POST …/incidents` (qty bound, cap 3/line, mã `INC-…`).
- [x] Upload evidence ≤5 (JPEG/PNG/WebP/MP4, magic + size); lưu `data/incident-evidence` (ClamAV core-data pipeline = follow-up).
- **Đầu ra:** public write; **kiểm chứng:** unit qty/cap + MIME reject.

### P14-T08 — Schema `lot_incident` (+ evidence)

- [x] Migration `20261130180000_lot_incident_public_trace` + Prisma (`sales` schema).
- [x] Không tái dùng `QualityIssue`.
- **Đầu ra:** DDL; **kiểm chứng:** migrate trên môi trường deploy.

### P14-T09 — ERP inbox QA / CSKH

- [x] `/trace/incidents` + `GET/PATCH /api/v1/trace/incidents`; policy `trace:incident:*` (managers); nav MANAGERS; hint N≥3; evidence meta.
- **Đầu ra:** inbox MVP; **kiểm chứng:** warehouse_manager/admin.

### P14-T10 — Quarantine / Recall wire + portal reflect

- [x] QA set `quarantined`/`recalled` + `lot_status_audit`; trading chặn `qualityStatus !== available`.
- [x] Portal map live quality → banner.
- **Đầu ra:** đồng bộ trạng thái; **kiểm chứng:** recall banner + block xuất.

---

## P14-T11 — Gate G14

- [ ] AC BRD-Trace §5 pass (multi-lot token, qty validation, threshold N, RECALLED banner, privacy).
- [ ] Hub deep-links T01–T04 smoke; public rate-limit/privacy; incident append-only.
- [ ] Hồ sơ [evidence/G14.md](evidence/G14.md) (khi đóng gate).
- **Bằng chứng:** API fixtures, UI mobile screenshot/scan, threshold fixture, negative privacy tests.

---

## Hồ sơ giao theo từng task

| Task | Tệp/đầu ra cụ thể | Điều kiện kiểm chứng trước khi đóng |
| --- | --- | --- |
| P14-T01 | `app/(erp)/trace/*` đọc searchParams; hub spec §URL | Deep-link batchId/documentId/direction |
| P14-T02 | Lot picker UI + catalog/batch list API hiện có | Bắt buộc chọn 1 batch |
| P14-T03 | Nút trên receiving/receipt/issue detail clients | documentId thu hẹp graph |
| P14-T04 | `order-detail-client` links; assistant deep-link | ≤2 click đơn→lô→graph |
| P14-T05 | OpenAPI public order-trace; gateway public | Không leak cost/stock/PII |
| P14-T06 | `app/trace/[token]/page.tsx` mobile-first | Multi-lot lines; recall banner |
| P14-T07 | Public POST incidents + evidence upload | Qty bound; spam cap |
| P14-T08 | Prisma migration `lot_incident*` | Upgrade + fresh migrate |
| P14-T09 | ERP incident inbox UI + threshold job/rule | N=3 → alert |
| P14-T10 | qualityStatus gate trên trading/sales + portal | Block export; banner đỏ |
| P14-T11 | `evidence/G14.md` | Gate ký / AC checklist |

---

## Map AC BRD-Trace §5 → tasks

| AC (BRD) | Task |
| --- | --- |
| 1 token, SP 2 lô → đủ dòng chi tiết | T05, T06 |
| qty lỗi > qty mua → lỗi | T07 |
| 3 hóa đơn độc lập → cảnh báo + quarantine đề xuất/chặn xuất | T09, T10 |
| RECALLED → banner đỏ trên mọi QR chứa lô | T06, T10 |
| Public API không giá/tồn/hóa đơn khác | T05 |

---

## Ngoài phạm vi P14

- Shared-DB multi-tenant / auto federation incident.
- Auto hoàn tiền / cổng thanh toán.
- Gộp lot passport vào invoice token.
- Đổi kiến trúc outbox/projector (chỉ link runbook lag worker).
- AiPanel trên trang lô/document (R8).

---

## Runbook liên quan

- Lag banner “Cần kiểm tra worker trace”: outbox `destination=traceability` — xem worker `outbox-dispatcher` / `deploy/observability/failure-runbook.md`.
- Scenario thao tác: [deploy/scenarios/trace-lot-ai.md](../../deploy/scenarios/trace-lot-ai.md).
