# UI Spec — Public Invoice Trace Portal v1 (P14 Track B)

**Trạng thái:** Implemented MVP (P14-T05…T10); G14 formal còn mở.

**Surface:** anonymous `/trace/{token}` (khách lẻ). **SoT:** [BRD-Trace.md](../requirements/BRD-Trace.md), [phase-14-invoice-public-trace.md](phase-14-invoice-public-trace.md), ADR 0019.  
**Không nhầm với:** lot passport `/passport/{token}` (P08).

## 1. Mục tiêu

- Quét QR trên hóa đơn POS/PDF → xem sản phẩm/lô đã mua (allowlist).
- Báo cáo sự cố theo **một dòng lô** trên hóa đơn; nhận mã `INC-…` và theo dõi trạng thái.
- DN tiếp nhận ở ERP; quarantine/recall phản ánh banner trên portal.

## 2. Token & URL

| | |
| --- | --- |
| QR content | `{PUBLIC_BASE_URL}/trace/{rawToken}` only |
| DB | `sales.order_trace_token.token_hash` (SHA-256); raw chỉ lúc mint/reissue |
| Status | `active` \| `revoked` → revoked/unknown = 404 giống passport |

## 3. API contract (public)

### 3.1 Read

`GET /api/v1/public/orders/trace/{token}`

**Response allowlist (illustrative):**

```json
{
  "enterprise": { "displayName": "…", "logoUrl": null },
  "order": { "publicRef": "…masked…", "fulfilledAt": "ISO-8601" },
  "lines": [
    {
      "lineKey": "orderLineId+batchId",
      "productName": "…",
      "publicLotCode": "…",
      "quantity": "1.000",
      "unit": "CAI",
      "producedOn": null,
      "expiresOn": "…",
      "safetyStatus": "normal|investigating|quarantined|recalled",
      "timeline": [],
      "gaps": []
    }
  ],
  "asOf": "ISO-8601"
}
```

**Cấm tuyệt đối:** unit cost, list price, margin, on-hand stock, other customers, internal supplier ids (trừ policy public origin), warehouse ids nội bộ, staff PII.

Headers: `Cache-Control: no-store` khi bất kỳ line `safetyStatus` ∈ {quarantined, recalled}.

### 3.2 Submit incident

`POST /api/v1/public/orders/trace/{token}/incidents`

Body: `lineKey` / ids ổn định, `issueType`, `affectedQuantity`, `description`, `reporterName`, `reporterContact`, evidence refs.

`issueType` enum: `damaged | expired | packaging_quantity | counterfeit_suspect | other`.

**Validation:** `1 ≤ affectedQuantity ≤ purchased qty` của đúng dòng lô; max submits / line (default 3); rate-limit IP.

**Success:** `{ incidentCode, status: "submitted" }`.

### 3.3 Evidence upload

Reuse file pipeline (scan MIME, size caps: image ≤10MB, video ≤30MB, ≤5 files). Lưu tách; public chỉ capability URL ngắn hạn nếu cần xem lại trên portal (không path đoán được).

## 4. UI mobile-first (`/trace/[token]`)

### 4.1 States

| State | UI |
| --- | --- |
| Loading | Skeleton ngắn |
| Not found / revoked | Thông báo trung tính, không gợi ý enumeration |
| OK | Header DN + danh sách dòng |
| Has recalled line | Banner đỏ đầu trang + hướng dẫn liên hệ |

### 4.2 Header

- Logo / tên doanh nghiệp phát hành  
- Mã hóa đơn rút gọn (mask theo config)  
- Ngày mua / fulfill  
- Badge “Nguồn gốc từ hệ thống Nexora của đơn vị bán” (không claim chứng nhận bên thứ ba nếu không có evidence)

### 4.3 Danh sách dòng

- Một sản phẩm xuất nhiều lô → **tách dòng theo lô** (BRD FR-03.2).  
- Mỗi dòng: tên SP, mã lô public, qty, HSD, `safetyStatus`, nút **Chi tiết** / **Báo cáo vấn đề**.

### 4.4 Chi tiết lô

- Timeline/public evidence chỉ field passport-compatible allowlist.  
- Không nút “xem tồn kho” / giá.  
- Link tùy chọn sang lot passport **chỉ khi** DN đã phát QR passport cho lô đó (không bắt buộc P14).

### 4.5 Form báo cáo

- Loại lỗi (bắt buộc), số lượng, mô tả ≤1000, họ tên + SĐT/email, upload ≤5 (JPEG/PNG/WebP/MP4; magic-byte + size; lưu local MVP — ClamAV/core-data = follow-up).  
- Sau gửi: mã `INC-…`, trạng thái *Đã tiếp nhận* → cập nhật khi QA đổi (poll nhẹ hoặc reload).  
- Cap spam: disable nút khi đã đủ số lần submit.  
- **Runtime:** page client-fetch `GET /api/v1/public/orders/trace/{token}` (tránh `DYNAMIC_SERVER_USAGE` dưới Cache Components); submit `multipart/form-data` hoặc JSON.

## 5. ERP back-office (liên kết UX)

Không nằm trên public page; staff dùng `/trace/incidents` (P14-T09; nav **managers** / policy `trace:incident:*`):

- List: code, lô, loại, status, createdAt  
- Detail: reporter, evidence checksum/type, deep-link `/trace?batchId=` (ERP hub), order id, peer-count cùng lô  
- Actions: investigating / resolved / rejected + note; Quarantine / Recall → `lot_status_audit` + chặn xuất

## 6. Redaction & gateway

- Route public chỉ GET portal + GET/POST incident APIs; không cookie session ERP.  
- Gateway: rate-limit, body size, method allowlist (học từ passport public tests).  
- Audit: ghi nhận submit với token_hash prefix / incident id — không log raw token dài hạn.

## 7. Kiểm chứng portal

- [ ] Multi-lot invoice → đủ dòng.  
- [ ] Qty invalid → 422.  
- [ ] Privacy JSON không chứa cost/stock.  
- [ ] RECALLED banner trên mọi scan chứa lô.  
- [ ] Revoked token → 404.  
- [ ] Mobile layout usable (thumb reach form).
