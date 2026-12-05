# Roadmap Nexora

Cập nhật: 2026-12-05. Nhãn: ✅ Đã có · 🟡 Một phần · 🧭 Roadmap · ⛔ Ngoài phạm vi.

Quy tắc: mục **cần code/schema/hạ tầng** chỉ ghi kế hoạch — triển khai riêng có phê duyệt. Không hứa ngày cụ thể khi chưa có owner.

## Gần (trước / quanh chung kết)

| ID | Tên | Lý do | Trạng thái | Phụ thuộc | Tiêu chí hoàn thành | Loại |
| --- | --- | --- | --- | --- | --- | --- |
| R0 | Đóng G11 rehearsal thủ công | Chứng minh hoàn thiện & thân thiện H-P-D-I | 🟡 **chủ dự án báo manual PASS; biên bản chi tiết còn mở** (KL-12) | DX-Lab UI, G11.md | [Bản ghi xác nhận của chủ dự án](documents/phase-plan/evidence/owner-manual-demo-2026-12-05.md); bổ sung commit, vai trò, bước T03–T08 và ký [G11-manual-rehearsal](documents/phase-plan/evidence/G11-manual-rehearsal.md). Demo 15p: [documents/demo/runbook.md](documents/demo/runbook.md) | Vận hành / QA |
| R2-docs | Ánh xạ EPCIS (tài liệu) | Giám khảo hỏi chuẩn trao đổi | 🟡 → tiến tới ✅ docs | Schema `trace_event` | File [EVENT-MODEL-AND-EPCIS.md](documents/guides/EVENT-MODEL-AND-EPCIS.md) khớp schema; không claim tuân thủ | Tài liệu |
| R9 | Kênh cộng đồng / landing thử nghiệm | Điểm thu hút cộng đồng | 🧭 | Repo public, Issues | Có trang/kênh phản hồi + link từ README | Tài liệu / ops |

## Tiếp theo

| ID | Tên | Lý do | Trạng thái | Phụ thuộc | Tiêu chí hoàn thành | Loại |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | Liên thông Internet (TLS, URL công khai) | Biến liên doanh từ Docker nội bộ thành thực tế | 🧭 | ADR 0021, DNS/TLS | Hai instance trên host/domain khác gọi federation thành công qua HTTPS | Code + hạ tầng |
| R2-code | Export/import EPCIS 2.0 | Chuẩn hóa trao đổi ngoài Nexora | 🧭 | R2-docs | Fixture golden + test round-trip; chưa tuyên bố conformance trừ khi có bộ kiểm | Code (phê duyệt) |
| R3 | Neo hash ngoài DB | Khắc phục hash cùng DB | 🧭 | TRUST-AND-LIMITS | Verify phát hiện sửa checksum sau khi đã neo | Code (phê duyệt) |
| R4 | Chữ ký theo khóa doanh nghiệp | Chống chối bỏ | 🧭 | R3 hoặc song song | Verify chữ ký khi federation/passport | Code (phê duyệt) |
| R8 | Zero-Trust + GitOps có controller | Nguyên lý (iv) đề thi | 🧭 / 🟡 gateway | KL-01 | Gateway OIDC đã có; GitOps Done chỉ khi có Argo/Flux (hoặc BTC chấp nhận alternate có bằng chứng) | Hạ tầng |

## Sau

| ID | Tên | Lý do | Trạng thái | Phụ thuộc | Tiêu chí hoàn thành | Loại |
| --- | --- | --- | --- | --- | --- | --- |
| R5 | WORM / backup bất biến / DBA hardening | Giảm rủi ro chủ DB | 🧭 | R3 | Procedure + kiểm chứng restore/WORM | Ops |
| R6 | IT–OT sâu hơn (cảm biến → sự kiện) | Nguyên lý (ii) | 🟡 simulated | `POST /api/v1/ot/readings`, KL-04 | Vẫn gắn lot; không gọi là digital twin production | Code / demo |
| R7 | Tách vòng đời nóng/lạnh | Nguyên lý (i) | 🟡 archive JSONL | `workers/archive-export.ts` | Không gọi là lakehouse; mở rộng lưu trữ lịch sử có chủ đích | Code |
| R10 | Pilot nông sản xuất khẩu | Kiểm chứng giá trị ngách | 🧭 | R0, VALUE-AND-MARKET | Có đối tác thử + phản hồi ghi nhận | Kinh doanh |

## Ghi chú nguyên lý đề thi (tóm tắt)

Chi tiết bảng: [`documents/referents/OLP_2026_ALIGNMENT.md`](documents/referents/OLP_2026_ALIGNMENT.md).
