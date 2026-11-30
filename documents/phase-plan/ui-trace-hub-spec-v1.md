# UI Spec — Trace Hub ERP v1 (P14 Track A)

**Trạng thái:** Implemented (P14-T01…T04). Inbox khách `/trace/incidents` = Track B (managers).

**Surface:** authenticated `/trace` (ADR 0016). **Engine:** vẫn gọi M04 APIs theo **một batch UUID**; hub chỉ thêm lối vào nghiệp vụ. **SoT phase:** [phase-14-invoice-public-trace.md](phase-14-invoice-public-trace.md).

## 1. Mục tiêu UX

- Giảm “dán UUID”; staff đi từ sản phẩm / chứng từ / đơn POS / AI → graph.
- Giữ banner độ mới projector (lag) — không che giấu dữ liệu thiếu.
- Không vẽ cây “cả product” khi chưa chọn lô.

## 2. URL contract

| Param | Bắt buộc | Ý nghĩa |
| --- | --- | --- |
| `batchId` | Cho graph | UUID lô local |
| `documentId` | Không | Thu hẹp backward theo chứng từ cùng lô |
| `direction` | Không (default `backward`) | `backward` \| `forward` — focus section tương ứng |

Ví dụ:

- `/trace?batchId={uuid}`
- `/trace?batchId={uuid}&documentId={docUuid}&direction=backward`
- `/trace?batchId={uuid}&direction=forward`

**Hành vi load:** nếu có `batchId` hợp lệ → prefill input + tự fetch section theo `direction`. UUID invalid → thông báo lỗi, không gọi API.

## 3. Bố cục trang `/trace`

Thứ tự section (một composition dọc, không dashboard card dày):

1. **Tiêu đề** — Truy xuất nguồn gốc  
2. **TraceStatus** — lag / caught_up (giữ copy hiện tại; link runbook khi `lagging`)  
3. **Lot finder** (T02) — tìm theo sản phẩm hoặc mã lô + issuer  
4. **Truy ngược** — form batchId + documentId (T01 prefill)  
5. **Tác động xuôi** — form batchId  
6. **Passport / QR / Evidence / Federation** — giữ P08 (không đổi contract trong P14 hub)

## 4. Lot finder (product → batch)

**Input:** tìm sản phẩm (name/SKU) hoặc `(issuerInstanceId, lotCode)`.

**Output list batch:** `batchId`, `localCode`, `originLot`, `qualityStatus`, `expiresOn`, optional `visibleQuantity` nếu `inventory:stock:read`.

**Rules:**

- ≥2 ứng viên → bắt buộc chọn một dòng trước khi “Mở truy ngược/xuôi”.
- Ambiguous lot code hai issuer → hiện cả hai; không auto-pick.
- Click dòng → set `batchId` trên URL (replace searchParams) và mở graph.

## 5. Deep-link từ chứng từ (T03)

| Nguồn UI | Điều kiện | Target |
| --- | --- | --- |
| Receipt / Receiving detail (confirmed) | Có line `batchId` | `/trace?batchId=&documentId=&direction=backward` |
| Issue detail (confirmed) | Có line `batchId` | backward (nguồn) và/hoặc forward (impact) — nếu nhiều lô: menu theo dòng |
| Transfer detail | Tương tự issue | forward ưu tiên nếu đang điều tra lan tỏa |

Nhãn nút: **Truy xuất nguồn gốc**. Multi-lot: danh sách dòng → từng nút / select.

## 6. Deep-link từ đơn POS / sales (T04)

Trên order detail (fulfilled, có `sales_order_line_lot`):

- Bảng: sản phẩm, lot code, qty, `batchId` (có thể rút gọn), hành động **Truy xuất**.
- Block QR invoice: hiển thị `PUBLIC_BASE_URL` + `qrPath` (`/trace/{token}`); reissue giữ API hiện có.
- Phân biệt rõ: QR **hóa đơn** (khách lẻ) ≠ QR **passport lô** (P08).

## 7. Deep-link từ AI assistant

Khi `POST /api/v1/ai/chat` trả `status: answered` và có batch trong sources:

- UI thêm link text: `Xem trên Trace` → `/trace?batchId={uuid}`.
- Không nhúng full graph trong chat; không mở AiPanel trên trang lô (R8).

## 8. Quyền & lỗi

| Tình huống | UX |
| --- | --- |
| Thiếu `trace:read` | 403 rõ, không partial graph |
| Batch not found | Thông báo; gợi ý lot finder |
| Projector lagging | Banner đỏ/cam; graph vẫn hiện node đã có + gap `projection_pending` |
| Gap remote/partner | Copy lý do đã có (`remote_source_unavailable`, …) |

## 9. Kiểm chứng hub

- [ ] URL prefill + auto-fetch backward/forward.
- [ ] Product picker bắt buộc chọn lô khi >1.
- [ ] Nút từ receiving/issue/order dẫn đúng query.
- [ ] Assistant link chỉ khi có batch UUID.
- [ ] Không lộ private buyer / cost trên hub (dùng API M04 hiện có).
