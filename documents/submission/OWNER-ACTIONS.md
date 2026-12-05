# Owner actions — OLP PMNM 2026 (không agent bịa)

Checklist việc **chỉ owner/contest lead** có thể hoàn tất. Agent đã chuẩn bị docs/scripts; các ô dưới đây vẫn trống cho đến khi có người thật xác nhận.

## 1. Merge & release (PoF-3)

- [ ] PR `docs/contest-alignment` (hoặc tương đương) merge vào `develop` rồi `main` theo quy ước đội.
- [ ] Trên `main`: chạy đúng [`RELEASE-v0.1.0.md`](./RELEASE-v0.1.0.md) (checks → `prep:release-archive` → annotated tag `v0.1.0` → `gh release create` + `.tar.gz`/sha256).
- [ ] Dán Release URL + sha256 + timestamp vào [`checklist.md`](./checklist.md) §B/D.
- [ ] Xác nhận anonymous browse: https://github.com/Olympic-NEU/Nexora (PoF-1).

## 2. AC-13 second-person (PoF-4 / KL-08)

- [ ] Peer clone `git clone --branch v0.1.0 …` trên máy/VM sạch.
- [ ] Điền template trong [`../phase-plan/evidence/p13-t03.md`](../phase-plan/evidence/p13-t03.md).
- [ ] Không đánh dấu PASS nếu chỉ agent/host cũ đã chạy.

## 3. G11 rehearsal + video (SP-8/9/11 / R0)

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
