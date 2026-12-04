# Tutorial — Kết nối 2 instance Nexora (A ↔ B) để test

Hướng dẫn tay ngắn: dựng A + B, liên kết federation, kiểm tra UI, rồi thử **một lần bán hàng xuất kho A→B**.

Chi tiết ma trận kịch bản: [`two-enterprise-ab.md`](./two-enterprise-ab.md) · luồng hàng: [`ab-goods-flows.md`](./ab-goods-flows.md).

> **Lưu ý:** `npm run dev` trên máy chỉ là **một** UI/ERP. Hai DN phải là **hai stack Docker** (DB/Keycloak/gateway riêng). Đừng trộn session A và B trên cùng một tab.
>
> **Một đường với prod (ADR 0021):** liên kết dùng **URL cổng publish** + **UUID** `organization.instanceId`. Local cùng máy = stand-in internet; prod chỉ đổi domain/TLS. Không phụ thuộc Docker network `nexora-federation` / alias `gateway-*.nexora.test`.
>
> Smoke transport (host): `DEMO_ONLY=true node deploy/scripts/smoke-abc-federation.mjs a b 1` — gọi `http://127.0.0.1:1908x` (cùng outbound path với prod HTTPS).

---

## 0. Bản đồ nhanh

| | Instance A | Instance B |
|---|---|---|
| Compose project | `nexora-a` | `nexora-b` |
| Env | `deploy/instances/a.env` | `deploy/instances/b.env` |
| ERP / gateway (HTTP) | http://127.0.0.1:19080 | http://127.0.0.1:19081 |
| ERP (HTTPS A) | https://localhost:19443 | — |
| Keycloak host | `18080` | `18081` |
| Trust id (issuer UUID) | `organization.instanceId` trên A (copy từ `/admin/organization` hoặc fixture manifest) | tương tự trên B |
| Mã DN hiển thị | `ORG-A` | `ORG-B` |
| Compose slot | `INSTANCE_ID=a` (chỉ port/project) | `INSTANCE_ID=b` |

Tài khoản demo: lấy từ từng `*.env` (`KC_DEV_*`, `KC_ADMIN_*`, `KC_APPROVER_*`) — **không copy mật khẩu vào chat/commit**.

Cần ~8–12 GiB RAM trống cho hai stack. Set `ALLOW_LOCAL_FEDERATION_URLS=true` trên erp/worker demo để SSRF cho phép loopback/HTTP.

---

## 1. Chuẩn bị & khởi động

Từ thư mục `nexora/`:

```powershell
$env:DEMO_ONLY = "true"

# Env + routes (bỏ qua prepare nếu *.env đã có)
node deploy/scripts/prepare.mjs a
node deploy/scripts/prepare.mjs b
node deploy/scripts/render-apisix-routes.mjs deploy/instances/a.env
node deploy/scripts/render-apisix-routes.mjs deploy/instances/b.env

# (Khuyến nghị) sinh cert local nếu dùng HTTPS A
.\deploy\scripts\gen-local-certs.ps1

# Ghi cấu hình M2M A↔B vào env (chưa ghi secret vào git)
node deploy/scripts/prepare-abc-federation.mjs

# Bật A + B — đường liên kết = PUBLIC_BASE_URL host (không bắt buộc federation Docker net)
docker compose -f deploy/compose.yml -f deploy/compose.local-admin.yml `
  --env-file deploy/instances/a.env -p nexora-a --profile apps up -d --build

docker compose -f deploy/compose.yml -f deploy/compose.local-admin.yml `
  --env-file deploy/instances/b.env -p nexora-b --profile apps up -d --build
```

> Overlay `compose.federation-demo.yml` (DNS `.nexora.test`) là tùy chọn; smoke/tutorial chuẩn dùng `http://127.0.0.1:1908x`.

Đợi healthy:

```powershell
docker compose -f deploy/compose.yml --env-file deploy/instances/a.env -p nexora-a ps
docker compose -f deploy/compose.yml --env-file deploy/instances/b.env -p nexora-b ps
```

Fix user demo (bỏ MFA bắt buộc local) + seed + federation + Flowable:

```powershell
$env:DEMO_ONLY = "true"
node deploy/scripts/fix-local-demo-users.mjs deploy/instances/a.env
node deploy/scripts/fix-local-demo-users.mjs deploy/instances/b.env

foreach ($i in @("a", "b")) { node deploy/scripts/seed-abc.mjs $i }
node deploy/scripts/configure-abc-federation.mjs

# Bash (Git Bash / WSL) — BPMN duyệt phiếu xuất
bash deploy/scripts/deploy-flowable.sh a nexora-a
bash deploy/scripts/deploy-flowable.sh b nexora-b
```

`configure-abc-federation.mjs` tạo/ cập nhật **partner connection** hai chiều (M2M). Nếu chỉ muốn học UI liên kết, vẫn có thể làm tay mục 2; với demo local nên chạy script trước rồi đối chiếu trên `/partners`.

---

## 2. Đăng nhập & xác nhận hai DN độc lập

1. Mở **hai cửa sổ trình duyệt riêng** (hoặc profile khác nhau):
   - A: http://127.0.0.1:19080 (hoặc https://localhost:19443)
   - B: http://127.0.0.1:19081
2. Đăng nhập admin/staff theo từng env.
3. A: `/products` — tạo / xem SP của A.
4. B: `/products` — catalog **không** chứa SP vừa tạo trên A.

**PASS:** Hai org, hai catalog, hai session.

---

## 3. Liên kết đối tác trên UI (`/partners`)

Mỗi bên cần thấy đối tác kia với liên kết **Đã kết nối**.

### 3.1 Nếu đã chạy `configure-abc-federation.mjs`

1. A → `/admin/organization`: copy **mã định danh hệ thống** (UUID). B làm tương tự.
2. A → `/partners`: đối tác B với `issuerInstanceId` = UUID của B; cột Liên kết = **Đã kết nối** (sau configure script).
3. B → `/partners`: đối xứng với UUID của A.
4. **Kiểm tra liên kết** = handshake (UUID remote khớp mã đã lưu).

### 3.2 Làm tay (khi chưa seed federation)

**Trên A**

1. `/partners` → **Thêm đối tác**
   - Tên thương mại: ví dụ `DN B`
   - Mã nội bộ: `PARTNER-B`
   - Mã định danh hệ thống: **UUID** của B (từ `/admin/organization` trên B — không dùng `nexora-b`)
2. **Thiết lập liên kết**
   - Địa chỉ hệ thống đối tác: `http://127.0.0.1:19081`
   - Ủy quyền hai chiều: client id / secret ref / token URL theo env M2M
3. **Lưu liên kết** → **Kiểm tra liên kết** (phải khớp UUID).

**Trên B** — đối xứng với UUID A và `http://127.0.0.1:19080` (hoặc HTTPS A).

**PASS:** Hai chiều đều *Đã kết nối*; Kiểm tra liên kết OK.

> Partner **không** gắn cố định “NCC/KH”. Khi A xuất sang B, A là nhà cung cấp *trên chiều đó*; B là bên nhận.

---

## 4. Test nghiệp vụ tối thiểu — A xuất, B nhận

### 4.1 Chuẩn bị tồn trên A

1. A: có kho + SP + tồn (seed-abc thường đã có; nếu không: `/trading/inbound` nguồn **local** → duyệt/confirm nếu cần SoD).
2. Ghi nhận tồn trước khi xuất.

### 4.2 A — Bán hàng xuất kho

1. Đăng nhập user có `inventory_clerk` (thường staff).
2. `/trading/partner-outbound`
3. Chọn SP / kho / số lượng (không bắt buộc chọn lô — hệ thống FEFO).
4. Tạo phiếu → **Gửi duyệt**.
5. Đăng nhập **approver khác creator** → `/trading/approvals` → Duyệt.
6. Staff: **Xác nhận xuất kho** (tồn A giảm).
7. Cùng wizard: chọn đối tác B → **Gửi thông báo nhận hàng** (không trừ tồn lần hai).

### 4.3 Chờ gửi kỹ thuật

- Worker A đẩy outbox `transfer.announced`.
- A: chi tiết thông báo / `/partners` theo dõi — trạng thái kỹ thuật (`pending` → ACK) nếu B sống.
- Nếu B tắt: outbox retry / dead-letter — **không** tạo phiếu xuất thứ hai.

### 4.4 B — Nhập từ đối tác

1. B: `/trading/inbound` → hàng đến từ đối tác.
2. Mở thông báo từ A → nhập **actual** (≤ sent) → map lô nếu UI yêu cầu → xác nhận.
3. Tồn B tăng đúng actual.

### 4.5 A — Business receipt

1. A: mở thông báo chuyển hàng → `deliveryState` = `received` hoặc `partial`.

**PASS checklist**

- [ ] Tồn A giảm đúng qty đã confirm issue  
- [ ] Tồn B tăng đúng actual  
- [ ] Không trừ tồn lần hai khi gửi thông báo  
- [ ] Technical ACK ≠ đã nhận đủ hàng (chỉ receiving mới là business receipt)

---

## 5. Script thay / bổ sung UI

```powershell
$env:DEMO_ONLY = "true"
# Journey hàng hoá A↔B (cần federation + Flowable + seed)
node deploy/scripts/journey-ab-goods.mjs
```

Smoke M2M (tuỳ env/token): xem `deploy/scripts/smoke-abc-federation.mjs`, `partner-handshake.mjs`.

---

## 6. Sự cố thường gặp

| Triệu chứng | Việc kiểm |
|---|---|
| Không đăng nhập admin (`invalid_grant`) | `fix-local-demo-users.mjs` + đúng password trong `*.env` |
| Không submit/duyệt issue | Deploy Flowable BPMN; SoD creator ≠ approver; membership warehouse |
| Gửi thông báo mãi pending / dead letter | B gateway/worker sống? Network `nexora-federation`? Retry trên `/partners` |
| B không thấy thông báo | Liên kết hai chiều? Inbox/mapping gap → reprocess trên hub |
| `npm run dev` không thấy B | Dev host chỉ một instance; test A↔B trên cổng 19080/19081 |

Runbook federation: [`../../documents/phase-plan/runbook-p09-federation.md`](../../documents/phase-plan/runbook-p09-federation.md).

---

## 7. Thứ tự nên làm trong một buổi test

1. Up A + B + federation script (mục 1)  
2. Login 2 browser (mục 2)  
3. Xác nhận `/partners` Đã kết nối (mục 3)  
4. Một vòng xuất A → nhận B (mục 4)  
5. (Tuỳ chọn) `journey-ab-goods.mjs` hoặc chiều ngược B→A  

Xong bốn bước trên là đủ để khẳng định **hai instance đã kết nối và giao dịch được**.
