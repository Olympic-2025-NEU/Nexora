# Phase 08 — M04 Traceability, Passport và QR

**Mục tiêu:** lịch sử lô dựa trên chứng từ/event có nguồn, truy ngược/truy xuôi, công bố theo policy. **Phụ thuộc:** G07, D08. **Unblock:** federation và DX-Lab. **AC:** AC-08/09 local; AC-07/09 xuyên A/B/C kết thúc ở P09.

**UI surfaces (ADR 0016):** browser ERP trace hub under **`/trace`** (auth; query deep-links mở rộng ở **P14**); **lot** public passport stays **`/passport/{token}`**. Do not mount under `/admin`. **Invoice** public portal **`/trace/{token}`** + customer lot incidents = **[Phase 14](phase-14-invoice-public-trace.md)** (không gộp với lot `qr_token`).

## P08-T01 — Mô hình provenance và liên kết lô

- [x] Migration `trace_event`, `trace_link`, `passport_projection`, `qr_token`; mỗi event có issuer-qualified batch ID, source document/event, occurred/recorded time, event version, evidence refs, verification status. [Bằng chứng T01](evidence/p08-t01.md).
- [x] Link goods receipt/issue có phân bổ nguồn tường minh và lượng theo dòng; transfer/receiving/stocktake/sale giữ provenance nguồn đã xác nhận. Dữ liệu issue không khai báo phân bổ vẫn hiện `local_allocation_unknown`, remote vẫn `missing/pending`, không tự suy diễn. [Bằng chứng đóng T01](evidence/p08-t01-allocation.md).
- [x] Chốt uniqueness `(issuer, eventId)` và source action để retry handler không tạo event trùng; không tạo event từ Draft/rollback. [Bằng chứng T01](evidence/p08-t01.md).
- **Đầu ra:** schema và trace port; **kiểm chứng:** movement/event truy được tới chứng từ nguồn.

## P08-T02 — Projector từ domain event

- [x] Consumer outbox xây trace event sau commit, có lease/retry/dead-letter, version handler; rebuild projection từ log nguồn deterministic. [Bằng chứng T02](evidence/p08-t02.md).
- [x] Nếu consumer down, nghiệp vụ local vẫn confirm; UI hiển thị projection lag thay vì báo lịch sử đầy đủ sai. Alert khi lag vượt ngưỡng. [Bằng chứng T02](evidence/p08-t02.md).
- [x] Test duplicate/out-of-order event, missing source và replay sau restore; không cho actor sửa tay lịch sử confirmed. [Bằng chứng T02](evidence/p08-t02.md).
- **Đầu ra:** projector + metrics; **kiểm chứng:** cùng nguồn phát lại cho cùng trace, không mất event.

## P08-T03 — Backward trace

- [x] Từ batch hoặc chứng từ tại C truy ngược qua link nguồn tường minh; có depth 1–10, visited set chống cycle, snapshot cursor, phân trang và quyền `trace:read`. Phiếu nhập/xuất cùng lô là bối cảnh, không tự gán phân bổ lượng. [Bằng chứng T03](evidence/p08-t03.md).
- [x] Trong P08 chỉ có local links; nguồn remote chưa có federation hiển thị `missing`, projector chưa bắt kịp hiển thị `pending`; không tự bịa producer hoặc xác nhận partner. P09 nối thêm verified summaries A/B. [Bằng chứng T03](evidence/p08-t03.md).
- [x] API trả node/edge/source/verification/occurredAt/recordedAt và gap rõ để UI dựng timeline; test cycle, branch và cùng lot code khác issuer. [Bằng chứng T03](evidence/p08-t03.md).
- **Đầu ra:** backward query; **kiểm chứng:** chain local đúng và gap rõ.

## P08-T04 — Forward trace và impact list

- [x] Từ batch cần kiểm tra tìm issue, transfer, receiver và sale record downstream; dedupe theo issuer-qualified IDs, không tiết lộ bên mua/private field nếu thiếu quyền. [Bằng chứng T04](evidence/p08-t04.md).
- [x] Báo affected quantity/partner theo dữ liệu biết được, tách `confirmed`, `partner-asserted`, `unknown`; kết quả có thời gian dữ liệu và gap markers. [Bằng chứng T04](evidence/p08-t04.md).
- [x] Test lô chia nhiều nhánh, partial receiving, sale tại C; P09 chạy lại xuyên instance cho AC-09. [Bằng chứng T04](evidence/p08-t04.md).
- **Đầu ra:** impact API/UI tối thiểu; **kiểm chứng:** nguồn ID và số lượng khớp chứng từ.

## P08-T05 — Chính sách công bố Passport

- [x] Allowlist field public/partner/private cho organization, product, batch, timeline, evidence; version policy và owner phê duyệt; mặc định private. [Bằng chứng T05](evidence/p08-t05.md).
- [x] Projection công khai chỉ từ dữ liệu đã confirm + evidence `clean` có quyền public; không trả secret, PII, giá, tồn nội bộ, file private hoặc toàn bộ raw event. T05 chưa công bố evidence nào; T07 mới gắn file clean/public. [Bằng chứng T05](evidence/p08-t05.md).
- [x] Rebuild và revoke projection khi policy/quality thay đổi; retention/caching và invalidation có test. Audit ai đổi policy. T06 sẽ kiểm trạng thái active ở public endpoint với `no-store`. [Bằng chứng T05](evidence/p08-t05.md).
- **Đầu ra:** policy engine/projection; **kiểm chứng:** snapshot public contract không chứa field cấm.

## P08-T06 — QR token và endpoint public

- [x] QR chứa URL/token opaque ngắn gọn, không chứa ID đoán được hay dữ liệu nhạy cảm. Token có lifecycle active/revoked, rate limit và kiểm tra input. [Bằng chứng T06](evidence/p08-t06.md).
- [x] Gateway public route chỉ GET/HEAD Passport; private route trace yêu cầu auth; anti-enumeration, cache header và lỗi revoked/unknown không lộ metadata. [Bằng chứng T06](evidence/p08-t06.md).
- [x] UI in/tải QR và trang mobile Passport hiển thị nguồn/tình trạng xác minh/gap, không gắn nhãn chứng nhận không có bằng chứng. [Bằng chứng T06](evidence/p08-t06.md).
- **Đầu ra:** QR + Passport UI/API; **kiểm chứng:** scan thật, revoke, guessing và private leak tests.

## P08-T07 — Evidence và chất lượng lịch sử

- [x] Gắn attachment đã scan với document/trace event bằng checksum và visibility; URL capability 60 giây chỉ sau policy check, kiểm lại quyền tại thời điểm tải. [Bằng chứng T07](evidence/p08-t07.md).
- [x] Timeline thể hiện date, issuer, source ID, actual/sent discrepancy, verification status; kiểm tra timezone và thứ tự occurred vs recorded. [Bằng chứng T07](evidence/p08-t07.md).
- [x] Dữ liệu nguồn sai/missing đánh dấu trạng thái điều tra; không âm thầm chuẩn hóa hay xóa provenance. [Bằng chứng T07](evidence/p08-t07.md).
- **Đầu ra:** evidence viewer/provenance fields; **kiểm chứng:** file infected/private không xuất hiện trên Passport.

## P08-T08 — Gate G08

- [x] Trace local và Passport/QR chạy từ chứng từ M03 thật; AC-08 pass ở gate tự động local. Backward/forward local, duplicate event, policy/revoke/privacy tests pass. [Bằng chứng G08](evidence/G08.md).
- [x] AC-07/09 cross-instance chưa đánh dấu Done cho tới G09; ghi rõ những gap trước khi nhận federation. [Bằng chứng G08](evidence/G08.md).
- **Bằng chứng:** event→source links, API graph fixture, QR scan, policy snapshot, projector retry logs.

## Hồ sơ giao AI theo từng task

| Task | Tệp/đầu ra cụ thể | Điều kiện kiểm chứng trước khi đóng |
| --- | --- | --- |
| P08-T01 | `0007_traceability.sql`: `trace_event`, `trace_link`, `passport_projection`, `qr_token` đúng schema v1; trace port `contexts/traceability/`. | Event issuer-qualified, document source FK, unique external event; same lot code khác issuer tách; không event từ Draft. |
| P08-T02 | `workers/trace-projector.ts` nhận domain outbox event v1, upsert idempotent `core_record(kind='trace_projection')` theo `core-record-payloads-v1.md`, build link/source/checksum; lag metric. | Replay/duplicate cho cùng graph; worker down khiến lag rõ nhưng M03 vẫn confirm; rebuild từ nguồn khớp checksum. |
| P08-T03 | `/lots/{id}/trace/backward` DFS/BFS bounded depth<=10 + visited set, node/edge/gap shape ở API spec. | Receipt→issue→transfer local link đúng, remote B chưa tới ở P08 thì gap; cycle không loop, quyền private vẫn được check. |
| P08-T04 | `/lots/{id}/trace/forward` + impact UI, join issue/transfer/receiving/sale qua trace links. | Nhánh nhiều transfer/partial không duplicate; quantity có source; chưa có downstream summary thì hiển thị unknown, không claim đầy đủ. |
| P08-T05 | `contexts/traceability/application/passport-policy.ts`: explicit allowlist `{productName,publicLotCode,originIssuer,timeline,verificationState,gaps,asOf}` + policy version, projection builder. | Raw row/PII/giá/stock/file private không vào JSON public; policy revoke/rebuild invalidates cache. |
| P08-T06 | QR random >=128 bit, DB chỉ `token_hash`, `/qr` create/revoke và public Passport route/UI. | Scan URL trên mobile, token revoked/unknown 404, enumeration/rate test, không raw batch UUID trong QR. |
| P08-T07 | `trace_event` evidence refs đến attachment `clean` có partner/public policy; timeline source/occurred/recorded/verification. | Infected/pending/private file không có link public; missing/partner_asserted hiển thị đúng, timezone UTC→local chỉ UI. |
| P08-T08 | `evidence/G08.md` graph fixture/QR/privacy snapshot/projector crash/replay. | AC-08 pass; AC-07/09 xuyên instance chờ G09, không đánh dấu sớm. |
