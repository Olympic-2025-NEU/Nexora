# Tin cậy dữ liệu & giới hạn (Trust and Limits)

Tài liệu này mô tả **những gì Nexora đã chứng minh được** về toàn vẹn dữ liệu, **giới hạn thừa nhận** khi doanh nghiệp tự chủ PostgreSQL, và **hướng khắc phục** (roadmap). Không tuyên bố “bất biến tuyệt đối”.

Nhãn: ✅ Đã có · 🟡 Một phần · 🧭 Roadmap · ⛔ Ngoài phạm vi MVP

## 1. Đã có (chống thao tác qua API / vai trò ứng dụng)

| Cơ chế | Nhãn | Bằng chứng trong repo |
| --- | --- | --- |
| Trigger bất biến chứng từ/dòng đã `confirmed` | ✅ | Migration trading; tấn `trading_confirm:immutable_*`; test `tests/platform/trading.integration.mjs` |
| `trace_event` không UPDATE/DELETE | ✅ | Migration traceability; `tests/platform/trace-schema.integration.test.ts` |
| `platform.audit_log`, `inventory.stock_movement`: runtime SELECT+INSERT | ✅ | Migration GRANT/REVOKE; audit integration tests |
| Hash JCS + SHA-256 (trace summary, federation inbox, file, approval line snapshot) | ✅ | `contexts/traceability/domain/provenance.ts`; P09 inbox; file integrity fail-closed |
| Liên doanh: OIDC M2M; cùng message khác hash → 409; `partner_asserted` ≠ `local_verified` | ✅ | ADR 0005/0008; federation inbound tests; UI/DX-Lab nhãn xác thực |
| File/evidence: checksum bytes ≠ metadata → từ chối stream | ✅ | Core Data public evidence / scan paths |

Các cơ chế trên **fail-closed** với `app_runtime` / gọi API giả mạo. Chúng **không** thay thế kiểm soát vận hành DBA.

## 2. Giới hạn thừa nhận

| Rủi ro | Hệ quả |
| --- | --- |
| Chủ sở hữu Postgres / `migrator` / superuser | Có thể `DISABLE TRIGGER`, sửa qty và `checksum_hex` cùng lúc, sửa `stock_balance` hoặc xóa audit |
| Hash lưu **cùng database** | Không tự chứng minh “không bị đục” nếu thiếu neo ngoài DB |
| Vault / HSM / WORM vật lý | ⛔ Ngoài phạm vi MVP (ghi trong scope/D11) |
| Liên thông hiện tại | 🟡 Docker nội bộ; Internet công khai = 🧭 R1 |

Đối chiếu vận hành: [`../phase-plan/evidence/known-limitations.md`](../phase-plan/evidence/known-limitations.md).

## 3. Hướng khắc phục (roadmap)

| ID | Hướng | Mục tiêu |
| --- | --- | --- |
| R3 | Neo hash ngoài DB (đối tác giữ gốc / timestamp / sổ bất biến chọn lọc) | Phát hiện sửa lịch sử sau khi đã chia sẻ |
| R4 | Chữ ký số theo khóa từng doanh nghiệp (secret store → HSM nếu cần) | Chống chối bỏ giữa các bên |
| R5 | WORM / backup bất biến / hạn chế offline `migrator` | Giảm cửa sổ DBA sửa online |
| — | Hash chain `prev_checksum` trên `trace_event` / outbox | Phát hiện đứt chuỗi trong instance |

Xem [`../../ROADMAP.md`](../../ROADMAP.md).

## Trả lời nhanh: Vì sao chưa dùng Blockchain?

Blockchain công cộng hoặc permissioned full stack tăng chi phí vận hành, độ trễ và độ phức tạp cho SME nông sản, trong khi Nexora đã có: DB riêng từng DN, sự kiện có hash + xác thực M2M, và phân biệt `partner_asserted` / `local_verified`. Ưu tiên gần là **neo hash / chữ ký ngoài DB** (R3–R4) — đạt mục tiêu chống chối bỏ có chọn lọc mà không bắt mọi bên tham gia ledger chung. Blockchain không bị cấm vĩnh viễn; chỉ **không** là mặc định MVP và không được claim như đã triển khai.
