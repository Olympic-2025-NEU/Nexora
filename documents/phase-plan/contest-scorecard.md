# Bảng đối chiếu chấm điểm OLP PMNM 2026

Nguồn: **Thể lệ cuộc thi phần mềm nguồn mở - OLP 2026.pdf**, trang 1–3; **Quick-guide-to-DXOS.pdf**, trang 4–5; **Đề thi phần mềm nguồn mở - OLP 2026.pdf**, mục 3–6. Đây là checklist kế hoạch, chưa phải điểm tự chấm. PoF = **Point of Failure** (50 điểm trước chung kết); sản phẩm/showcase = 50 điểm tại chung kết. Điều kiện tiên quyết: giấy phép OSI-approved và mã nguồn truy cập tự do trên Internet.

Cập nhật trạng thái: **2026-12-05** (contest alignment). Chi tiết Claim↔Evidence: [`../referents/OLP_2026_ALIGNMENT.md`](../referents/OLP_2026_ALIGNMENT.md).

| Mục | Điểm tối đa | Yêu cầu và lỗi dễ bị trừ điểm | Task/gate | Bằng chứng cụ thể | Trạng thái 2026-12-05 |
| --- | ---: | --- | --- | --- | --- |
| PoF-1 Quản lý mã nguồn Internet | 5 | Repo công khai có web viewer, mở truy cập, lịch sử commit thật | P00-T04, P13-T03/T09 | https://github.com/Olympic-NEU/Nexora · Issues | ✅ Ready |
| PoF-2 Giấy phép OSI | 10 | License trong từng tệp mã, toàn văn, mục đích sử dụng và phụ thuộc tương thích | P00-T04, P13-T04 | `LICENSE`, SPDX scan, NOTICE, `check:licenses` | ✅ Ready (refresh inventory lúc tag) |
| PoF-3 Release | 5 | Ít nhất một release **trước thời điểm nộp**, có version; định dạng mở (ưu tiên `.tar.gz` + checksum) | P13-T06/T08 | Tag **`v0.1.0`**, [release](https://github.com/Olympic-NEU/Nexora/releases/tag/v0.1.0); GitHub Source code tar.gz | ✅ Published 2026-12-05 (custom `.tar.gz` asset optional follow-up) |
| PoF-4 Build từ source | 10 | Hướng dẫn build chạy được; config trước build; tool mở; app chạy ngoài thư mục source | P01-T02/T07, P13-T03 | README + `deploy/README.md`; AC-13 peer pending | 🟡 Docs ready; KL-08 second-person mở |
| PoF-5 Thư viện/gói đính kèm | 10 | Ghi rõ dependency; package manager; không bundle/sửa source dependency | P00-T01/T04, P13-T04 | lockfile, NOTICE, không `vendor/` | ✅ Ready |
| PoF-6 Tài liệu/giao tiếp | 10 | README/hướng dẫn rõ, bug tracker, changelog | P00-T04, P13-T01/T04 | README, Issues, CHANGELOG | ✅ Ready |
| Sản phẩm-7 Tính nguyên gốc | 10 | Quyết định kỹ thuật/nghiệp vụ khác biệt, có bằng chứng chạy | P09-T06/T07, P13-T07 | Private DB + federation actual≠sent, ADR | 🟡→✅ Demo narrative sẵn |
| Sản phẩm-8 Mức hoàn thiện | 10 | Demo chạy thật; AC-01…13 và lõi headless | G00–G13, P13-T02 | CI/e2e; [chủ dự án xác nhận manual PASS](evidence/owner-manual-demo-2026-12-05.md); G09/G10/G11 formal còn mở | 🟡 PASS theo owner; thiếu bằng chứng từng bước |
| Sản phẩm-9 Thân thiện | 10 | Người dùng thao tác được; lỗi/trạng thái rõ; a11y | P11-T01…T08 | DX-Lab; [chủ dự án xác nhận manual PASS](evidence/owner-manual-demo-2026-12-05.md); G11 chi tiết chưa ký | 🟡 PASS theo owner; thiếu thiết bị/ảnh/log |
| Sản phẩm-10 Phát triển bền vững | 10 | Tài liệu kỹ thuật, công cụ hỗ trợ, cài đặt/đóng góp | P12-T07/T08, P13-T01/T04/T06 | ARCHITECTURE, ADR, runbook, CI, release `v0.1.0` | ✅ / 🟡 — release có; CONTRIBUTING vẫn tùy chọn |
| Sản phẩm-11 Showcase/cộng đồng | 10 | Trình diễn thuyết phục; điểm mở; cộng đồng | P13-T07/T08 | [`../demo/runbook.md`](../demo/runbook.md); video fallback | 🟡; Internet = R1 (không claim) |

## Cổng nộp bài

- [x] Repo public và release **`v0.1.0`** đã tồn tại (published 2026-12-05T09:45:35Z); đo timestamp/tag trước khi gửi bài.
- [x] Source archive `.tar.gz` + sha256 đã chuẩn bị cục bộ từ tag `v0.1.0` ([hash](../submission/RELEASE-v0.1.0.md)); upload custom assets lên Release còn tùy chọn.
- [ ] AC-13 cài đặt trên máy sạch bởi người thứ hai (nếu chưa có biên bản).
- [x] Đủ `LICENSE`, SPDX, NOTICE, bug tracker, changelog, README; thêm CONTRIBUTING/SECURITY/CODE_OF_CONDUCT trên `develop`.
- [ ] Đã xác minh hạn nộp với BTC: đề từng ghi `06/12/2025`; thể lệ mùa 2026 ghi chấm 7–9/12/2026 — **không tự chọn**.
- [ ] Hồ sơ gửi đúng kênh; giữ receipt. Push Git ≠ nộp bài.

## Non-claims khi chấm / demo

- Compose + CI ≠ GitOps (KL-01).
- OT chỉ simulated (KL-04).
- Federation hiện Docker nội bộ — không claim Internet (R1).
- Không claim tuân thủ EPCIS 2.0.
