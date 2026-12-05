# Demo script — A → B → C (chỉ bước đã có đường chạy trong repo)

**Môi trường:** Docker Compose; federation trên **mạng nội bộ**. RAM trống ≥ 8 GiB (một instance) / ≥ 12 GiB (A+B+C). Chuẩn bị theo [README](../../README.md) và [deploy/README.md](../../deploy/README.md). Runbook 15 phút: [`../demo/runbook.md`](../demo/runbook.md).

**Không claim:** GitOps Done · OT production · EPCIS tuân thủ · bất biến tuyệt đối với DBA · G11 đã đóng.

## Chuẩn bị

1. Tag release **`v0.1.0`** (khi đã phát hành) hoặc checkout `main`/commit nộp bài.
2. `npm ci` → `bootstrap` instance A (và B/C nếu đủ RAM).
3. Seed / deploy Flowable BPMN theo deploy scripts.
4. Video dự phòng sẵn (máy hẹp / OOM — KL-05).

## Luồng đề xuất (map H-P-D-I)

| Bước | Không gian | Việc | Ghi chú trung thực |
| ---: | --- | --- | --- |
| 1 | **H** | Đăng nhập SSO (Staff / Approver khác nhau) trên DX-Lab hoặc ERP UI | Cần hai user; MFA theo ADR vai trò quản trị/duyệt |
| 2 | **P** | A: tạo lô + phiếu xuất cho B; Approver duyệt tại inbox | Flowable `goods-issue-approval`; creator ≠ approver |
| 3 | **P** | B: Receiving Confirmation (actual có thể ≠ sent); xuất một phần cho C | “Nhận message ≠ nhận đủ hàng” |
| 4 | **D** | C: bán theo lô; phát hành QR; mở Passport public | Chỉ field policy; không giá vốn/tồn nội bộ |
| 5 | **D** | Timeline / forward-backward: nhãn `local_verified` / `partner_asserted` | |
| 6 | (tin cậy) | Thử sửa chứng từ confirmed qua SQL với **role ứng dụng** → trigger từ chối; replay federation hash khác → 409 | Chỉ demo nếu đã rehearsal ổn; **không** demo bằng superuser rồi gọi là bất biến |
| 7 | **I** | `/assistant` (DX-Lab) hoặc ERP AI: tra cứu + Draft; người confirm | AI không tự confirm tồn |

## Phương án dự phòng

| Sự cố | Xử lý |
| --- | --- |
| Không đủ RAM A+B+C | Demo topology/API trên A + giải thích DB riêng; video A→B→C |
| DX-Lab chậm | Chuyển ERP UI tương đương; vẫn gọi cùng API gateway |
| AI/provider down | Deep link dữ liệu trực tiếp; nhấn mạnh HITL |
| G11 chưa đóng | Nói rõ: UI + smoke phủ 4 vùng; rehearsal thủ công còn mở |

## Liên kết bằng chứng

- G11: `documents/phase-plan/evidence/G11.md`
- Known limitations: `documents/phase-plan/evidence/known-limitations.md`
- Trust: `TRUST-AND-LIMITS.md`
