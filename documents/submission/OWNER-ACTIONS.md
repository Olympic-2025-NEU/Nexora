# Owner actions — OLP PMNM 2026 (không agent bịa)

Checklist việc **chỉ owner/contest lead** có thể hoàn tất. Agent đã chuẩn bị docs/scripts; các ô dưới đây vẫn trống cho đến khi có người thật xác nhận.

## 1. Merge & release (PoF-3)

- [x] Tag + GitHub Release **`v0.1.0`** published (2026-12-05T09:45:35Z) — https://github.com/Olympic-NEU/Nexora/releases/tag/v0.1.0 · commit `ad7cb02`.
- [x] Release URL + timestamp recorded in [`checklist.md`](./checklist.md) §B.
- [x] Custom source archive + SHA-256 prepared locally from published `v0.1.0`; see [release record](RELEASE-v0.1.0.md).
- [ ] Optional: người có quyền release upload hai tệp trong `dist/release/` lên GitHub Release (GitHub auto Source code tar.gz đã có).
- [ ] Xác nhận anonymous browse: https://github.com/Olympic-NEU/Nexora (PoF-1).

## 2. AC-13 second-person (PoF-4 / KL-08)

- [ ] Peer clone `git clone --branch v0.1.0 …` trên máy/VM sạch.
- [ ] Điền template trong [`../phase-plan/evidence/p13-t03.md`](../phase-plan/evidence/p13-t03.md).
- [ ] Không đánh dấu PASS nếu chỉ agent/host cũ đã chạy.

## 3. G11 rehearsal + video (SP-8/9/11 / R0)

- [x] Chủ dự án xác nhận đã kiểm tra thủ công và kết quả PASS; [bản ghi](../phase-plan/evidence/owner-manual-demo-2026-12-05.md) chưa có commit hoặc ảnh/log.
- [ ] Chạy [`../phase-plan/evidence/G11-manual-rehearsal.md`](../phase-plan/evidence/G11-manual-rehearsal.md); ghi PASS/FAIL/BLOCKED từng task.
- [ ] Ghi video fallback A→B→C (hoặc A + topology) trước chung kết — xem [`../demo/runbook.md`](../demo/runbook.md).
- [ ] Cập nhật R0 trong [`../../ROADMAP.md`](../../ROADMAP.md) chỉ khi rehearsal đã ký.

## 4. BTC / nộp bài (KL-09)

- [ ] Xác nhận hạn + kênh với BTC (đề 06/12/2025 vs thể lệ 7–9/12/2026 — **không đoán**).
- [ ] Điền [`checklist.md`](./checklist.md) §A.
- [ ] Gửi thư/form theo thể lệ; lưu receipt vào §B.
- [ ] Nhớ: **push Git ≠ đã nộp**.

## 5. Non-claims (đọc to trước showcase)

- Không GitOps Done, không OT thật, không EPCIS compliant, không Internet federation, không fake peer AC-13 / BTC receipt.
- Giới hạn: [`../phase-plan/evidence/known-limitations.md`](../phase-plan/evidence/known-limitations.md).

## 6. GitHub About và kênh bảo mật

- [ ] Người có quyền quản trị điền **Description**: `Nexora — open-source inter-enterprise goods traceability with private databases and authenticated federation events.`
- [ ] Thêm topics: `traceability`, `supply-chain`, `open-source`, `dx-os`, `nextjs`, `postgresql`.
- [ ] Bật GitHub private vulnerability reporting hoặc công bố một kênh bảo mật riêng cho [SECURITY.md](../../SECURITY.md). Agent chưa có quyền quản trị kho để làm các bước này.
