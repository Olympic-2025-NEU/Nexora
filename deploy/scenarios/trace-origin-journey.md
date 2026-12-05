# Kịch bản test — Nguồn nhập & sơ đồ đường đi hàng hoá

**Mục tiêu:** Xác nhận UI `/trace` trả lời đúng hai câu hỏi giám khảo hay hỏi:

1. **Nguồn nhập** của lô tại doanh nghiệp đang xem là ai / chứng từ nào?
2. **Đường đi** lô đã qua những doanh nghiệp nào (sơ đồ A → B…)?

**Phạm vi:** A → B (stack đang chạy). Topology/login: [`two-enterprise-ab.md`](./two-enterprise-ab.md). Luồng hàng đầy đủ: [`ab-goods-flows.md`](./ab-goods-flows.md).

**Không claim:** EPCIS 2.0 tuân thủ · C bắt buộc · QR điện thoại (G11 còn mở).

```mermaid
flowchart LR
  subgraph A["ORG-A"]
    L[Nhap local NCC]
    LotA[Lo available]
    Out[Xuat partner_transfer]
    L --> LotA --> Out
  end
  subgraph Wire["Federation"]
    Ann[Thong bao chuyen hang]
  end
  subgraph B["ORG-B"]
    Rec[Nhan hang doi tac]
    LotB[Lo B + nguon nhap = A]
    Trace["/trace: nguon + duong di"]
    Rec --> LotB --> Trace
  end
  Out --> Ann --> Rec
  Trace -.->|backward| Out
  Trace -.->|custody / route| A
```

---

## 0. Chuẩn bị (một lần)

| # | Việc | Kỳ vọng |
| --- | --- | --- |
| 0.1 | A `:19080`, B `:19081` up; MFA đã clear | Login được |
| 0.2 | `$env:DEMO_ONLY='true'; node deploy/scripts/fix-local-demo-users.mjs deploy/instances/a.env` (và `b.env`) | `dev-staff` / `demo-admin-*` / `demo-approver-*` |
| 0.3 | Partner A↔B active (`/partners`) | Liên kết 2 chiều |
| 0.4 | A có tồn lô `available` (nhập local hoặc seed) | `/inventory/balances` > 0 |
| 0.5 | Ghi baseline: `productName`, `localCode` lô A, qty xuất | Dùng lại ở checklist |

**User SoD (khuyến nghị):**

| Instance | Tạo phiếu xuất | Duyệt |
| --- | --- | --- |
| A | `demo-admin-a` hoặc clerk | `demo-approver-a` |
| B | — | — (chỉ receiving) |

---

## T1 — Nguồn nhập nội bộ (baseline trên A)

**Mục tiêu:** Phân biệt lô nhập local với lô nhận từ đối tác.

| Bước | Thao tác | PASS |
| --- | --- | --- |
| T1.1 | A: `/trading/inbound` → nguồn **local** → tạo + confirm receipt (vd tôm / gạo ST25) | Tồn A tăng |
| T1.2 | A: `/batches` → mở lô vừa tạo → **Truy xuất** hoặc `/trace?batchId=<uuid>` | Mở hub |
| T1.3 | Khối **Nguồn nhập của lô tại đơn vị này** | `sourceName` = NCC local / nhập nội bộ (không phải ORG-B) |
| T1.4 | **Đường đi giữa các doanh nghiệp** | Chỉ **một** điểm (ORG-A) hoặc chưa có hop đối tác |
| T1.5 | Timeline sự kiện | Có `Nhập kho` (`trading.receipt.confirmed.v1`), nhãn **Chứng từ tại đơn vị** (`local_verified`) |

**FAIL nếu:** Khối nguồn nhập trống sau khi receipt confirm; hiện tên DN B trên lô chỉ mới nhập local.

---

## T2 — Chuyển A → B rồi đọc nguồn nhập phía B

**Mục tiêu:** Trên B, nguồn nhập phản ánh DN A (và mã lô phía nguồn nếu có).

Thực hiện luồng hàng (rút gọn G2 trong `ab-goods-flows.md`):

1. A: `/trading/partner-outbound` (hoặc issues `partner_transfer`) xuất qty **N** → Approver duyệt → Confirm.
2. A: gửi thông báo nhận hàng / transfer confirm tới B.
3. B: `/trading/inbound` (Nexora) → receiving → chọn kho → confirm (actual = N hoặc partial có ghi chú).
4. B: nếu lô còn `inspect` → `/batches` → **Nhả QC** / mark available (cần lý do).

| Bước | Thao tác trên B | PASS |
| --- | --- | --- |
| T2.1 | `/batches` hoặc `/inventory/balances` → lấy `batchId` lô vừa nhận | Có lô mới / tồn +actual |
| T2.2 | `/trace?batchId=<uuid-B>` | Hub load không lỗi |
| T2.3 | **Nguồn nhập của lô tại đơn vị này** | `sourceName` chỉ về **ORG-A / đối tác A** (không nhầm NCC local B) |
| T2.4 | Dòng phụ | Có `productName` · `localCode` B; nếu có thì `mã lô phía nguồn` = `localCode` A |
| T2.5 | Timeline | Có **Nhận hàng từ đối tác** (`trading.receiving.confirmed.v1`); có thể kèm sự kiện partner (`partner_asserted` / thông tin từ đối tác) |

**FAIL nếu:** Nguồn nhập trống; ghi NCC nội bộ B cho hàng vừa receiving từ A; không có sự kiện receiving.

---

## T3 — Sơ đồ đường đi doanh nghiệp (A → B)

**Mục tiêu:** Khối **Đường đi giữa các doanh nghiệp** đúng thứ tự custody.

| Bước | Thao tác | PASS |
| --- | --- | --- |
| T3.1 | Trên B `/trace?batchId=<uuid-B>` → xem ô đường đi | Chuỗi hiển thị **ORG-A → ORG-B** (tên từ `participantNames`) |
| T3.2 | So với A: mở `/trace?batchId=<uuid-A>` (lô gốc đã xuất) | Phía A: chặng A; có **Xuất kho** / **Chuyển đến đối tác**; forward (nếu mở) thấy tác động phía B khi đã share |
| T3.3 | Ghi chú UI | Nếu có “chờ đối chiếu” / amber: chấp nhận khi gap `remote_source_*` — ghi vào biên bản, không coi PASS đầy đủ |
| T3.4 | Custody trail | Nếu UI ghi “Lịch sử các lần chuyển hàng được doanh nghiệp gửi kèm”: `custodyTrail` có hop A; `custodyTrailComplete` = true là PASS mạnh |

**PASS mạnh:** A → B không missing hop, không gap đỏ trên route.

**PASS yếu (ghi chú):** Route đúng chiều nhưng 1 hop “chờ đối chiếu” — vẫn chứng minh được khái niệm đường đi.

---

## T4 — Backward / Forward chuyên sâu

Mở `<details>` **Công cụ truy xuất và đối soát chuyên sâu** trên cùng trang `/trace`.

| Bước | Thao tác | PASS |
| --- | --- | --- |
| T4.1 | Backward từ lô B | Thấy liên kết về sự kiện xuất/transfer phía A hoặc gap có lý do đọc được (tiếng Việt) |
| T4.2 | Forward từ lô A (sau khi B đã nhận) | Có impact / sự kiện phía nhận (nếu policy/share cho phép) |
| T4.3 | Không trộn lô | Đổi `batchId` khác → đường đi/nguồn nhập đổi theo lô |

---

## T5 — Đối chứng âm (không được lẫn)

| Case | Cách | Kỳ vọng |
| --- | --- | --- |
| T5.1 | Lô chỉ nhập local trên B | Đường đi **không** hiện A |
| T5.2 | A bán POS nội bộ (không partner_transfer) | B không có receiving; `/trace` B không tự sinh hop A |
| T5.3 | Mở `/trace` không `batchId` | Không crash; chọn lô từ dashboard |

---

## Checklist biên bản (copy nhanh)

```
Ngày: __________  Build/commit: __________
Sản phẩm / lô A: ____________________  qty xuất: ____
Lô B (sau nhận): ____________________  actual: ____

[ ] T1 Nguồn nhập local A đúng
[ ] T2 Nguồn nhập B = đối tác A (+ mã lô nguồn nếu có)
[ ] T3 Đường đi A → B trên UI
[ ] T4 Backward/Forward không lỗi nghiêm trọng
[ ] T5 Đối chứng âm OK

Kết luận: PASS / PASS yếu / FAIL
Ghi chú gap: ________________________________
```

---

## API đối chiếu nhanh (optional)

Sau khi login session ERP (cookie/Bearer như UI), có thể đối chiếu:

```http
GET /api/v1/trace/lots?batchId=<uuid-B>&limit=1
GET /api/v1/lots/<uuid-B>/trace/backward?depth=10&limit=100
```

| Field | Ý nghĩa test |
| --- | --- |
| `items[0].sourceName` | Nguồn nhập tại DN hiện tại |
| `items[0].supplierLotCode` | Mã lô phía nguồn (A) |
| `data.custodyTrail[]` | Hop doanh nghiệp đã gửi kèm |
| `data.participantNames` | Tên hiện trên sơ đồ |
| `data.nodes[].verificationState` | `local_verified` vs thông tin đối tác |

---

## Liên kết

- Hàng hoá A↔B: [`ab-goods-flows.md`](./ab-goods-flows.md)
- Tutorial kết nối: [`tutorial-ab-connect.md`](./tutorial-ab-connect.md)
- Trace + AI: [`trace-lot-ai.md`](./trace-lot-ai.md)
- Demo tổng: [`documents/guides/DEMO-SCRIPT.md`](../../documents/guides/DEMO-SCRIPT.md)
