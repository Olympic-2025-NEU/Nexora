# Hướng dẫn liên kết A ↔ B trên UI (health-check + xác nhận hai phía)

Áp dụng local demo với `deploy/instances/a.env` / `b.env`. **Không dán mật khẩu thô** vào form — chỉ dùng `env:…`.

Liên quan: [tutorial-ab-connect.md](./tutorial-ab-connect.md), ADR [0021](../../documents/adr/0021-partner-link-internet-url-uuid.md).

---

## Bản đồ nhanh (lấy từ env)

| | Instance A (`a.env`) | Instance B (`b.env`) |
|---|---|---|
| UI / gateway HTTP | http://127.0.0.1:19080 | http://127.0.0.1:19081 |
| `PUBLIC_BASE_URL` | xem `a.env` (HTTPS A: `https://localhost:19443`) | `http://127.0.0.1:19081` |
| Trust UUID | `NEXORA_ISSUER_INSTANCE_ID` hoặc `/admin/organization` | tương tự |
| Outbound client → peer | `FEDERATION_OUTBOUND_CLIENT_1_ID` = `nexora-a-to-b` | `FEDERATION_OUTBOUND_CLIENT_1_ID` = `nexora-b-to-a` |
| Outbound secret ref | `env:FEDERATION_OUTBOUND_SECRET_1` | `env:FEDERATION_OUTBOUND_SECRET_1` |
| Inbound (peer gọi mình) | `FEDERATION_INBOUND_CLIENT_1_ID` = `nexora-b-to-a` | `FEDERATION_INBOUND_CLIENT_1_ID` = `nexora-a-to-b` |

UUID hiện tại (sau seed; nếu lệch, copy từ `/admin/organization`):

- A: `551a681e-86f5-4767-a092-435b99a56feb`
- B: `5980df99-386b-44f0-ac4d-486083e1a890`

`ALLOW_LOCAL_FEDERATION_URLS=true` phải bật trên cả hai (đã có trong `*.env`).

---

## Chọn địa chỉ khi điền form

| Bạn mở UI từ đâu | Địa chỉ hệ thống đối tác |
|---|---|
| **Host** `npm run dev` → http://localhost:3000 (instance A) | `http://127.0.0.1:19081` |
| **Gateway Docker** A → http://127.0.0.1:19080 | `http://host.docker.internal:19081` |
| **Gateway Docker** B → http://127.0.0.1:19081 | `http://host.docker.internal:19080` (hoặc HTTPS A nếu dùng) |

Trên Windows, từ host Next **đừng** dùng `host.docker.internal` (hay timeout). Trong container ERP thì **phải** dùng `host.docker.internal`, không dùng `127.0.0.1` (trỏ vào chính container).

Token URL = `{origin đối tác}/realms/nexora/protocol/openid-connect/token`.

---

## Luồng

1. Hai browser / profile riêng — đăng nhập admin A và admin B.
2. Mỗi bên đã có Partner đối diện (seed) hoặc **Thêm đối tác** + dán UUID đối phương.
3. **A** → `/partners` → **Thiết lập liên kết** → điền bảng dưới → **Lưu & gửi yêu cầu**.
4. A hiện **Đang chờ xác nhận**. B hiện **Yêu cầu đến** → **Nhận kết nối**.
5. Cả hai **Đã kết nối**. Chỉ khi đó **Kiểm tra liên kết** (M2M) mới có ý nghĩa.

---

## Form A → B (initiator)

Giả sử UI A trên **host** `:3000` hoặc bạn chủ đích gọi B qua loopback:

| Ô UI | Giá trị |
|---|---|
| Địa chỉ hệ thống đối tác | `http://127.0.0.1:19081` |
| Địa chỉ nhận thông báo | `http://127.0.0.1:19081/api/v1/federation/events` (auto) |
| Địa chỉ cấp quyền | `http://127.0.0.1:19081/realms/nexora/protocol/openid-connect/token` |
| Mã ủy quyền gửi đi | `nexora-a-to-b` ← `FEDERATION_OUTBOUND_CLIENT_1_ID` (a.env) |
| Tham chiếu mật khẩu ủy quyền | `env:FEDERATION_OUTBOUND_SECRET_1` |
| Phạm vi nhận phía đối tác | `erp-browser` |
| Mã đối tác được phép gửi đến chúng ta | `nexora-b-to-a` ← `FEDERATION_INBOUND_CLIENT_1_ID` (a.env) |
| Phạm vi nhận phía chúng ta | `federation:write` |

Nếu ERP A chạy **trong Docker** (mở :19080), đổi mọi `127.0.0.1:19081` → `host.docker.internal:19081`.

---

## Form B — Nhận kết nối

Khi A gửi thành công, B không cần mở wizard từ đầu: bấm **Nhận kết nối**, nhập:

| Ô | Giá trị |
|---|---|
| Tham chiếu mật khẩu ủy quyền gửi đi | `env:FEDERATION_OUTBOUND_SECRET_1` (b.env — secret của `nexora-b-to-a`) |

Outbound client trên connection inbound đã prefill từ link-request (`nexora-b-to-a`).

---

## Kiểm tra sau khi hai bên active

1. A và B: cột Liên kết = **Đã kết nối**.
2. **Kiểm tra liên kết** trên từng bên — UUID remote khớp.
3. Smoke (tuỳ chọn):

```powershell
$env:DEMO_ONLY = "true"
node deploy/scripts/smoke-abc-federation.mjs a b 1
```

Bỏ qua UI (ghi thẳng `active`):

```powershell
$env:DEMO_ONLY = "true"
node deploy/scripts/configure-abc-federation.mjs
```

---

## Bán hàng xuất kho A → B (sau khi đã liên kết)

Đường chính trên A: **`/trading/partner-outbound`** (không dùng form mục đích “Khác” trên `/trading/issues` nếu muốn gửi DN đối tác).

**Chọn doanh nghiệp nhận hàng** chỉ hiện khi phiếu đã **Đã xuất kho** (`confirmed`).

| Bước | Trạng thái (UI) | Việc làm |
|---|---|---|
| 1 | Nháp | Tạo phiếu xuất kho — **chọn Doanh nghiệp nhận hàng** (đã kết nối) → **Gửi duyệt** |
| 2 | Chờ duyệt | Người duyệt **khác** người tạo → **`/trading/approvals`** (**Việc chờ duyệt**). Role `warehouse_manager` hoặc quản trị viên. |
| 3 | Đã duyệt | **Xác nhận đã xuất kho** (trừ tồn) |
| 4 | Đã xuất kho | Chọn **Doanh nghiệp nhận hàng** (đã kết nối) → **Gửi thông báo nhận hàng** |
| 5 | — | B: `/trading/inbound` → nguồn **Nexora** → thấy tên/mã SP + SL gửi từ A → chọn kho + SL thực nhận (lô do backend) |

Thuật ngữ UI: không dùng “instance / Partner / workflow / line hash” trên màn nghiệp vụ.

ACK kỹ thuật `pending_dependency` / `UNKNOWN_LOT_MAPPING` trên inbox B là bình thường trước khi B tạo receiving (backend tự tạo SP/lô + bind) — không phải lỗi gửi từ A.

---

## Sự cố thường gặp

| Triệu chứng | Nguyên nhân / xử lý |
|---|---|
| A đã gửi thông báo, B không thấy trên Nhập hàng | Worker A không tới được B (URL `127.0.0.1` trong container). Endpoint phải `host.docker.internal:{port B}`; outbox `OUTBOUND_UNAVAILABLE` → sửa URL / requeue. Sau `delivered`, B: `/trading/inbound` nguồn Nexora. |
| B phiếu nhập chỉ hiện UUID SP | Announce cũ thiếu `productSnapshot` — xuất lại từ A (bản mới kèm tên/SKU) hoặc nhận vẫn được với tên placeholder. |
| A **Đang chờ**, B **Chưa cấu hình** | `Lưu & gửi yêu cầu` chưa tới B (timeout URL sai). Dùng đúng hàng “Chọn địa chỉ” ở trên; gọi lại request. |
| B **Đã kết nối**, A vẫn **Đang chờ** | Accept trên B thành công local nhưng callback sang A lỗi (trước đây activate trước callback). Refresh A sau khi đã đồng bộ, hoặc bấm lại **Nhận kết nối** trên B / chạy `configure-abc-federation.mjs`. |
| `INTERNAL_ERROR` / Prisma `pendingRole` | Host Next: `npx prisma generate` rồi restart `npm run dev` (DB đã migrate). |
| `OUTBOUND_SECRET_UNAVAILABLE` | ERP container thiếu biến `FEDERATION_OUTBOUND_SECRET_1` — kiểm tra `*.env` + recreate erp. |
| `LINK_IDENTITY_MISMATCH` | UUID Partner ≠ `instanceId` remote hello — sửa mã định danh hệ thống. |
| `Kiểm tra liên kết` 409 | Connection chưa `active` — hoàn tất nhận kết nối hai phía trước. |
| Xuất kho không chọn được DN nhận | Phiếu còn Chờ duyệt / Đã duyệt (chưa xuất). Duyệt → xác nhận đã xuất kho → rồi mới chọn B. |
| `APPROVAL_NOT_CONFIRMED` khi xuất | Bug cũ: confirm không gửi snapshot duyệt (đã sửa). Tải lại phiếu Đã duyệt rồi bấm **Xác nhận đã xuất kho** lại trên host Next mới / ERP. |
| Việc chờ duyệt `INTERNAL_ERROR` | Host `npm run dev` cần `FLOWABLE_BASE_URL=http://127.0.0.1:{FLOWABLE_HOST_PORT}/flowable-rest/service` + `FLOWABLE_ADMIN_USER` / `FLOWABLE_ADMIN_PASSWORD` trong `nexora/.env` (từ `a.env`), restart Next. Hoặc dùng gateway `:19080`. |
| Host Next treo **Đang tải phiên** / API 403 | Postgres mất publish host (`15432`/`15433`). Recreate kèm overlay: `docker compose -f deploy/compose.yml -f deploy/compose.dev-db-publish.yml --env-file deploy/instances/a.env -p nexora-a up -d --force-recreate --no-deps postgres` (tương tự B). Không recreate postgres chỉ với `compose.yml`. |

---

## Ghi chú bảo mật

- Form chỉ nhận **tham chiếu** (`env:FEDERATION_OUTBOUND_SECRET_1`), không dán giá trị secret từ `*.env`.
- File `*.env` local — không commit secret vào git / chat.
