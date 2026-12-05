# Mô hình sự kiện truy xuất & ánh xạ GS1 EPCIS 2.0

**Nhãn:** mô hình nội bộ ✅ Đã có · tuân thủ EPCIS 2.0 🧭 Roadmap (R2) — **chưa tuyên bố tuân thủ**.

Nguồn schema: `prisma/schema.prisma` → `TraceEvent` (`@@map("trace_event")`, schema `traceability`).

## Năm câu hỏi (mô hình hiện tại)

| Câu hỏi | Trường / nguồn trong Nexora |
| --- | --- |
| **Ai** | `issuerInstanceId` (ai ghi nhận sự kiện); `originIssuerInstanceId` + origin lot (lô gốc); actor nghiệp vụ qua chứng từ/`created_by` ngoài bảng event |
| **Cái gì** | `batchId`, `originLotId`, `eventType`, `summary` (JSON nội dung nghiệp vụ), `evidenceRefs` |
| **Ở đâu** | Chủ yếu trong `summary` / chứng từ liên kết (`documentId`) và ngữ cảnh kho trên document line — **không** có cột địa lý chuẩn EPCIS riêng trên `trace_event` |
| **Khi nào** | `occurredAt` (nghiệp vụ), `createdAt` (ghi nhận hệ thống) |
| **Tại sao** | `eventType` + quan hệ `TraceLink` (derived_from, allocation…) + `documentId` / chứng từ nguồn |

Trạng thái xác thực: `verificationState` (`local_verified` / `partner_asserted` / …). Toàn vẹn nội dung: `checksumHex` (JCS SHA-256 của summary + evidence refs).

## Trường `trace_event` → chiều EPCIS 2.0

| Trường Nexora | Chiều EPCIS (who/what/when/where/why) | Loại sự kiện EPCIS gợi ý | Trạng thái ánh xạ |
| --- | --- | --- | --- |
| `issuerInstanceId` | who (recorder / source system) | Mọi loại | Ánh xạ trực tiếp (ID instance, chưa EPCIS Party ID chuẩn) |
| `externalEventId` | eventID | Mọi loại | Ánh xạ trực tiếp (UUID nội bộ) |
| `eventType` | why / bizStep proxy | Object / Transaction tùy loại trading.* | Cần bổ sung bảng map bizStep/disposition chuẩn |
| `batchId` / `originLotId` | what (EPC/lot) | ObjectEvent / Aggregation | Cần bổ sung mã GS1/EPC URI |
| `occurredAt` | when (eventTime) | Mọi loại | Ánh xạ trực tiếp |
| `createdAt` | when (recordTime) | Mọi loại | Ánh xạ trực tiếp |
| `documentId` | why / bizTransaction | TransactionEvent | Một phần (tham chiếu nội bộ) |
| `summary` | what/where/why mở rộng | Tùy payload | Cần chuẩn hóa field EPCIS |
| `evidenceRefs` | chứng từ đính kèm | Extension | Không áp dụng 1-1 EPCIS core |
| `checksumHex` / `payloadVersion` | integrity (ngoài EPCIS core) | — | Không áp dụng EPCIS; giữ Nexora |
| `verificationState` | trust metadata | — | Không áp dụng EPCIS core |
| `sourceMessageId` | federation correlation | — | Không áp dụng EPCIS core |
| (thiếu) `readPoint` / `bizLocation` | where | ObjectEvent | Cần bổ sung |
| (thiếu) `bizStep` / `disposition` chuẩn GS1 | why | ObjectEvent | Cần bổ sung |
| (thiếu) Transformation / Aggregation đầy đủ | what | TransformationEvent / AggregationEvent | Cần bổ sung nếu có BOM/đóng gói |

## Lộ trình R2

1. Tài liệu ánh xạ ổn định (file này) — **đợt docs hiện tại**.
2. Export/import EPCIS 2.0 XML/JSON-LD từ sự kiện đã confirm — **cần code, có phê duyệt**.
3. Chỉ tuyên bố “tuân thủ” khi có bộ kiểm thử/conformance và quyết định sản phẩm — hiện **không** claim.

Liên quan: ADR 0008 (envelope federation), D05 (M2M), [`TRUST-AND-LIMITS.md`](./TRUST-AND-LIMITS.md).
