# Nexora — Hướng dẫn sản phẩm, liên kết & lộ trình

Tài liệu tổng hợp cho người dùng demo, QA và contributor mới.  
Nguồn chân lý khi mâu thuẫn: [`documents/referents/SOURCE_OF_TRUTH.md`](../referents/SOURCE_OF_TRUTH.md).

| Mục | Nội dung |
| --- | --- |
| §1 | Nexora là gì |
| §2 | USP — điểm khác biệt |
| §3 | Mục tiêu MVP & tiêu chí nghiệm thu |
| §4 | Tính năng theo module |
| §5 | Luồng kết nối A ↔ B (đầy đủ) |
| §6 | Luồng hàng liên DN sau khi đã liên kết |
| §7 | **Kịch bản demo hệ thống** (dễ hiểu — tham gia / sử dụng) |
| §8 | Mục tiêu phát triển sau MVP |
| §9 | Bản đồ tài liệu liên quan |

---

## 1. Nexora là gì

**Nexora** là nền tảng mã nguồn mở **truy xuất nguồn gốc liên doanh nghiệp**: self-hosted, mỗi bên giữ database riêng, trao đổi sự kiện có xác thực; quản lý sản phẩm/lô/kho/chứng từ là nguồn sinh dữ liệu truy xuất (không định vị như ERP đầy đủ).

| Nguyên tắc | Ý nghĩa |
| --- | --- |
| Một instance = một DN | Mỗi bản cài có PostgreSQL, Keycloak, gateway, người dùng và chính sách riêng |
| Không SaaS multi-tenant tập trung | Không dùng chung một DB nghiệp vụ cho nhiều DN |
| Traceability-native | Lô, tồn, chứng từ nhập–xuất–chuyển gắn nhau; sự kiện truy xuất phát sinh khi **confirm** |
| Federation | Liên DN qua API có xác thực (URL cổng + trust id), không chia sẻ database |
| AI hỗ trợ | Chỉ tạo Draft / tra cứu / cảnh báo theo quy tắc; người xác nhận nghiệp vụ |

Kiến trúc đích: Modular Monolith (Next.js) + DDD trên lõi DX-OS headless (SSO, API Gateway, dữ liệu, Workflow). Chi tiết: [`ARCHITECTURE.md`](../../ARCHITECTURE.md).

---

## 2. USP — điểm khác biệt

USP tổng thể (theo đề xuất Chương 1 / 3):

> **Nền tảng mã nguồn mở triển khai độc lập tại mỗi doanh nghiệp: truy xuất nguồn gốc gắn chứng từ hàng hóa, liên thông chuỗi cung ứng bằng sự kiện có kiểm soát — kèm phê duyệt quy trình và AI hỗ trợ (không tự quyết định).**

| Trụ cột USP | Nói ngắn |
| --- | --- |
| Open-source & self-hosted | Mã nguồn công khai (AGPL-3.0-only), DN tự host, tự tùy biến |
| Traceability gắn nghiệp vụ | Truy xuất không tách khỏi chứng từ/lô/tồn |
| Federated supply-chain | A↔B↔C qua API; mỗi bên giữ data; nhận message ≠ đã nhận đủ hàng |
| Process-driven control | Draft → duyệt (Flowable) → confirm; SoD; audit/outbox |
| Evidence-based AI | Tool gọi API đã phân quyền; Draft only; không confirm thay người |

**Không cạnh tranh Odoo/ERP đầy đủ về bề rộng module.** Giá trị nằm ở kiến trúc phân tán + truy xuất gắn nghiệp vụ + liên thông có kiểm soát.

---

## 3. Mục tiêu MVP

### 3.1. Phạm vi chức năng (Chương 6)

| Mã | Module | Trong MVP |
| --- | --- | --- |
| Platform | DX-OS adapter: SSO, Gateway, Prisma, Outbox, Audit, Flowable mẫu | Có |
| M01 | Tổ chức, thành viên/vai trò, đối tác, liên kết instance | Có |
| M02 | Sản phẩm, SKU, lô/batch, kho, tồn, biến động | Có |
| M03 | Nhập / xuất / chuyển / nhận liên DN / kiểm kê / ghi nhận bán theo lô | Có |
| M04 | Sự kiện truy xuất, QR/Passport, federation exchange/ack/retry | Có |
| AI01 | Tra cứu lô, tạo draft chứng từ, cảnh báo rule-based | Có (cơ bản) |

**Ngoài MVP:** kế toán/công nợ, CRM, POS đầy đủ, sản xuất/BOM, QC nhiều bước, thu hồi đa cấp, Workflow Builder tổng quát, SaaS multi-tenant một DB.

### 3.2. Tiêu chí nghiệm thu (AC-01…AC-13)

Nguồn: [`ACCEPTANCE_MVP.md`](../referents/ACCEPTANCE_MVP.md).

| Mã | Tiêu chí ngắn |
| --- | --- |
| AC-01 | Ba bản Nexora độc lập, mỗi bản một DB |
| AC-02 | Tài khoản + hồ sơ doanh nghiệp |
| AC-03 | Sản phẩm, lô, tồn kho |
| AC-04 | Phiếu nhập / xuất gắn lô |
| AC-05 | Chuyển thông tin lô giữa hai DN qua API |
| AC-06 | Xác nhận tiếp nhận thực tế ở DN nhận |
| AC-07 | Truy xuất lịch sử lô ≥ 3 DN |
| AC-08 | QR / lịch sử được phép công bố |
| AC-09 | Xác định giao dịch liên quan lô cần kiểm tra |
| AC-10 | AI tra cứu lô có kiểm soát |
| AC-11 | AI tạo draft; người confirm |
| AC-12 | Một quy trình phê duyệt mẫu (Flowable) |
| AC-13 | Cài lại từ repo + tài liệu nguồn mở |

OLP 2026 còn yêu cầu lõi headless (SSO, Gateway, dữ liệu cấu trúc/phi cấu trúc, Workflow) và ứng dụng minh họa H-P-D-I — xem [`OLP_2026_ALIGNMENT.md`](../referents/OLP_2026_ALIGNMENT.md).

### 3.3. Kịch bản demo trọng tâm

Ba instance độc lập:

1. **A (cung cấp)** — tạo SP/lô, nhập nội bộ, xuất liên DN cho B  
2. **B (phân phối)** — nhận từ A, xuất một phần cho C  
3. **C (bán lẻ)** — nhận, ghi nhận bán theo lô, phát hành QR  

Thứ tự phụ thuộc module: [`DEPENDENCIES.md`](../plans/DEPENDENCIES.md).

---

## 4. Tính năng theo module (MVP)

### Platform

- Đăng nhập OIDC (Keycloak); demo local qua `/auth/dev-token` khi `ALLOW_DEV_PASSWORD_LOGIN`
- API Gateway (APISIX), RBAC/job roles, audit, outbox DB-backed
- Workflow Flowable: phê duyệt goods issue mẫu (`goods-issue-approval`)
- Prisma Migrate, Docker Compose multi-instance

### M01 — System & Partner

- Hồ sơ tổ chức (`/admin/organization`), thành viên & vai trò (`/admin/members`)
- Đối tác (`/partners`): tạo, liên kết instance, kiểm tra kết nối
- Trust id: `organization.instanceId` (ưu tiên UUID — ADR 0021)

### M02 — Product & Inventory

- Danh mục sản phẩm / biến thể / UOM / danh mục
- Lô (batch): trạng thái, tồn theo kho, lịch sử biến động
- Kho / số dư (`/inventory`, `/products`, `/batches`)

### M03 — Trading & Distribution

| Luồng | UI gợi ý |
| --- | --- |
| Nhập nội bộ | `/trading/inbound` (local) |
| Xuất kho / chuyển đối tác | `/trading/partner-outbound`, `/trading/issues` |
| Phê duyệt xuất | `/trading/approvals` (Flowable) |
| Nhận hàng liên DN | `/trading/receivings/create` → confirm → hiện ở `/trading/inbound` |
| Chuyển kho / kiểm kê / bán | `/trading/transfers`, stocktakes, sales / POS |

Quy tắc quan trọng:

- Trạng thái chỉ đổi bằng action (`submit` / `approve` / `confirm` / …), không PATCH tùy ý  
- Confirm mới trừ tồn + ghi outbox federation (khi purpose liên DN)  
- AI / người dùng tạo Draft; confirm là hành động tường minh  

### M04 — Traceability & Federation

- Sự kiện truy xuất khi confirm chứng từ  
- Hub truy xuất nội bộ (`/trace`), sự cố lô  
- Public invoice / passport theo token (redact dữ liệu nhạy cảm)  
- Federation: `transfer.announced`, ACK kỹ thuật, retry / dead-letter  

### AI01

- Tra cứu lô / lịch sử qua tool API đã phân quyền  
- Tạo draft phiếu; không tự confirm  
- Cảnh báo theo quy tắc (risk rules)

---

## 5. Luồng kết nối A ↔ B (đầy đủ)

### 5.1. Bản đồ cổng (local demo)

| | Instance A | Instance B |
| --- | --- | --- |
| Compose project | `nexora-a` | `nexora-b` |
| Env | `deploy/instances/a.env` | `deploy/instances/b.env` |
| Gateway HTTP | http://127.0.0.1:19080 | http://127.0.0.1:19081 |
| Keycloak host | `:18080` | `:18081` |
| Postgres host | `:15432` | `:15433` |
| Org code | `ORG-A` | `ORG-B` |

Hai DN = **hai stack Docker** (DB/Keycloak riêng). Không dùng một `npm run dev` cho cả hai DN.

Chi tiết UI form: [`deploy/scenarios/ab-partner-link-ui.md`](../../deploy/scenarios/ab-partner-link-ui.md)  
Tutorial tay: [`deploy/scenarios/tutorial-ab-connect.md`](../../deploy/scenarios/tutorial-ab-connect.md)

### 5.2. Nguyên tắc ADR 0021

- Liên kết = **URL cổng publish** của đối tác + **trust id** (`organization.instanceId`)  
- Local cùng máy = stand-in internet; production chỉ đổi domain/TLS  
- Worker trong Docker **không** gọi được `127.0.0.1` của host → dùng `host.docker.internal:<port>`  
- **Tránh** endpoint `*.nexora.test` trừ khi đã bật overlay federation DNS  

### 5.3. Khởi động nhanh

```bash
# Từ root repo
DEMO_ONLY=true node deploy/scripts/prepare.mjs a
DEMO_ONLY=true node deploy/scripts/prepare.mjs b

# Build + up (ví dụ)
docker compose -f deploy/compose.yml -f deploy/compose.local-admin.yml \
  --env-file deploy/instances/a.env -p nexora-a --profile apps --profile core up -d --build
docker compose -f deploy/compose.yml -f deploy/compose.local-admin.yml \
  --env-file deploy/instances/b.env -p nexora-b --profile apps --profile core up -d --build

bash deploy/scripts/smoke.sh a nexora-a
bash deploy/scripts/smoke.sh b nexora-b
bash deploy/scripts/deploy-flowable.sh a nexora-a
bash deploy/scripts/deploy-flowable.sh b nexora-b

# MFA local (admin): bỏ CONFIGURE_TOTP để password grant
DEMO_ONLY=true node deploy/scripts/fix-local-demo-users.mjs deploy/instances/a.env
DEMO_ONLY=true node deploy/scripts/fix-local-demo-users.mjs deploy/instances/b.env
```

Hoặc: `./deploy/scripts/dev-up.sh --instance-a --apps` / `--instance-b --apps`.

### 5.4. Chuẩn bị M2M (khuyến nghị demo)

```bash
DEMO_ONLY=true node deploy/scripts/prepare-abc-federation.mjs   # ghi client/secret vào *.env (gitignored)
DEMO_ONLY=true node deploy/scripts/configure-abc-federation.mjs # upsert connection DB theo PUBLIC_BASE_URL
# Kiểm tra:
node deploy/scripts/check-ab-link.mjs
```

`configure-abc-federation` map `127.0.0.1` → `host.docker.internal` cho worker (xem `deploy/scripts/demo-partner-url.mjs`).

### 5.5. Liên kết trên UI (nếu làm tay)

1. Hai trình duyệt / profile: admin A (`19080`) và admin B (`19081`).  
2. Mỗi bên có Partner đối diện (seed hoặc **Thêm đối tác** + trust id).  
3. **A** → `/partners` → **Thiết lập liên kết** → điền URL/token/client theo bảng trong `ab-partner-link-ui.md`.  
   - ERP trong Docker: dùng `http://host.docker.internal:19081` (không dùng `127.0.0.1`).  
4. A: **Đang chờ**. B: **Yêu cầu đến** → **Nhận kết nối** (secret ref `env:FEDERATION_OUTBOUND_SECRET_1`).  
5. Cả hai **Đã kết nối** → **Kiểm tra liên kết** (M2M).  

### 5.6. Checklist tin cậy sau liên kết

| Kiểm tra | Kỳ vọng |
| --- | --- |
| `connection.status` hai chiều | `active` |
| `endpointUrl` / `outboundTokenUrl` | Worker-reachable (`host.docker.internal` local) |
| `NEXORA_ISSUER_INSTANCE_ID` (erp/worker) | Khớp `organization.instanceId` và `partner.issuerInstanceId` đối tác |
| Flowable BPMN | Candidate group `warehouse_manager,administrator` (deploy `--force` nếu inbox trống) |
| Smoke federation | `DEMO_ONLY=true node deploy/scripts/smoke-abc-federation.mjs a b 1` |

### 5.7. Sự cố thường gặp

| Triệu chứng | Nguyên nhân thường gặp | Hướng xử lý |
| --- | --- | --- |
| Admin login `MFA_REQUIRED` / `invalid_grant` | Keycloak bắt TOTP | `fix-local-demo-users.mjs` |
| Duyệt xuất: inbox `/trading/approvals` trống | BPMN cũ gắn `issue_approver` | `deploy-flowable.sh … --force` + đồng bộ candidate group |
| Xuất confirm rồi B không thấy | Outbound `OUTBOUND_UNAVAILABLE` (DNS `*.nexora.test` / `127.0.0.1` trong container) | Sửa endpoint → `host.docker.internal`; xem outbox `transfer.announced.v1` |
| B nhận 403 `WRONG_RECIPIENT` | Trust id env ≠ recipient trong envelope | Đồng bộ issuer id env ↔ DB |
| B “không thấy nhập” dù ACK OK | Nhầm màn hình | Thông báo chờ nhận: **`/trading/receivings/create`**; `/trading/inbound` chỉ phiếu đã tạo |

---

## 6. Luồng hàng liên DN (sau khi đã liên kết)

```mermaid
sequenceDiagram
  participant A as Instance A
  participant Flow as Flowable A
  participant Out as Outbox/Worker A
  participant B as Instance B
  Note over A: Nhập nội bộ + tồn available
  A->>A: Tạo Goods Issue purpose=partner_transfer
  A->>Flow: submit → pending_approval
  Flow->>A: approve (warehouse_manager / administrator)
  A->>A: confirm (trừ tồn + outbox)
  Out->>B: POST transfer.announced.v1
  B->>Out: 202 ACK (validated / pending_dependency)
  Note over B: /trading/receivings/create
  B->>B: Tạo Receiving + confirm actual qty
  Note over B: Lúc này mới cộng tồn & hiện Nhập hàng
```

### Bước tay gợi ý

1. **A:** tạo SP/lô, nhập nội bộ, đánh dấu lô `available`.  
2. **A:** `/trading/partner-outbound` (hoặc issues) → xuất tới Partner B → submit.  
3. **A:** `/trading/approvals` → duyệt → quay lại phiếu → **Confirm**.  
4. Kiểm tra outbox A: `transfer.announced.v1` = `delivered` (không `retry_due` / `dead_letter`).  
5. **B:** `/trading/receivings/create` → chọn thông báo → số thực nhận → tạo → confirm.  
6. **B:** `/trading/inbound` thấy phiếu nhận; tồn tăng theo actual.  

Luồng hàng chi tiết / checklist G0–G8: [`ab-goods-flows.md`](../../deploy/scenarios/ab-goods-flows.md).

---

## 7. Kịch bản demo hệ thống (dễ hiểu — tham gia / sử dụng)

Phần này dành cho **mọi người**: người thuyết trình, người chơi demo, người xem lần đầu.  
Kỹ thuật chi tiết vẫn ở §5–§6 và các file `deploy/scenarios/*`.

### 7.1. Câu chuyện một phút

Hãy tưởng tượng chuỗi cung ứng đơn giản:

| Vai | Doanh nghiệp demo | Instance | Cổng UI |
| --- | --- | --- | --- |
| Nhà máy / nhà cung cấp | **Công ty A** (`ORG-A`) | `nexora-a` | http://127.0.0.1:19080 |
| Nhà phân phối | **Công ty B** (`ORG-B`) | `nexora-b` | http://127.0.0.1:19081 |

**Câu chuyện:** Công ty A sản xuất (hoặc nhập) một lô hàng **“Demo Product A”**, rồi **bán/xuất** sang Công ty B.  
Hai công ty **không dùng chung một phần mềm đám mây**: mỗi bên chạy **một bản Nexora riêng**, có database riêng. Họ chỉ **liên kết có kiểm soát** (như “kết bạn doanh nghiệp”) rồi gửi **thông báo chuyển hàng**. Bên B **đối chiếu số thực nhận** rồi mới cộng tồn — vì *nhận được tin nhắn kỹ thuật ≠ đã nhận đủ hàng*.

Điều Nexora muốn chứng minh trong demo:

1. Mỗi DN tự chủ dữ liệu (self-hosted).  
2. Xuất–nhận gắn **mã lô** → truy xuất được.  
3. Liên DN qua API, không copy database.  
4. Có **duyệt** trước khi xuất (quy trình).  
5. (Tuỳ chọn) AI chỉ **gợi ý / draft**, người vẫn bấm xác nhận.

### 7.2. Ai tham gia demo? (phân vai)

Dùng **hai cửa sổ trình duyệt** (hoặc hai máy / hai profile): một cho A, một cho B.  
Tài khoản lấy từ `deploy/instances/a.env` và `b.env` — **không đọc mật khẩu to trong phòng demo**.

| Vai diễn | Ai cầm máy | Đăng nhập gợi ý | Việc chính |
| --- | --- | --- | --- |
| **Điều phối viên** | 1 người | — | Giới thiệu câu chuyện, chỉ slide/màn hình, nhắc “bước tiếp theo” |
| **Thủ kho A** | Người 1 | Staff A (`KC_DEV_*` trên A) hoặc Admin A | Tạo/nhập hàng, lập phiếu xuất cho B |
| **Người duyệt A** | Người 2 (hoặc cùng Admin A*) | Approver / Admin A | Duyệt phiếu xuất trên `/trading/approvals` |
| **Thủ kho B** | Người 3 | Staff / Admin B | Nhận thông báo, tạo phiếu nhận, confirm số thực tế |
| **Khán giả / QA** | Mọi người | Chỉ xem | Kiểm “PASS” theo bảng §7.5 |

\*Admin A có thể tự duyệt trong demo rút gọn; production nên tách người tạo ≠ người duyệt (SoD).

**Thời lượng gợi ý:** 10–15 phút (rút gọn A→B) · 25–30 phút (có giải thích + xem truy xuất).

### 7.3. Điều kiện trước khi “lên sóng”

Điều phối viên xác nhận trước giờ demo:

| # | Kiểm tra | PASS khi |
| --- | --- | --- |
| 1 | A và B đang chạy | Mở được `19080` và `19081`, trang login hiện |
| 2 | Đăng nhập được | Admin/staff A và B vào được dashboard |
| 3 | Đã liên kết đối tác | `/partners` hai bên = **Đã kết nối** |
| 4 | A có tồn | Có sản phẩm + lô `available` + số lượng > 0 (đã nhập local) |
| 5 | Duyệt xuất hoạt động | `/trading/approvals` không bị “mù” (Flowable đúng role) |

Chưa sẵn sàng? Làm §5 trước, rồi quay lại §7.

### 7.4. Kịch bản demo từng bước (A → B)

Đọc to cho khán giả nghe phần *“Nói gì”*; người cầm máy làm phần *“Làm gì”*.

#### Cảnh 0 — Giới thiệu (1 phút)

- **Nói gì:** “Hai công ty, hai hệ thống, không database chung. Hôm nay A gửi một lô hàng sang B.”  
- **Làm gì:** Chiếu đồng thời hai tab A/B (hoặc chuyển nhanh).

#### Cảnh 1 — Công ty A có hàng trong kho (2 phút)

| | |
| --- | --- |
| **Nói gì** | “Trước khi bán cho đối tác, A phải có tồn gắn lô — đây là gốc truy xuất.” |
| **Làm gì** | Trên A: xem `/products`, `/inventory` (hoặc nhập local tại `/trading/inbound` nếu chưa có tồn). |
| **PASS** | Thấy sản phẩm demo + tồn > 0 theo lô. |

#### Cảnh 2 — Kết nối đối tác (chỉ nhắc nếu chưa làm) (1 phút)

| | |
| --- | --- |
| **Nói gì** | “Hai DN ‘kết bạn’: đồng ý URL + mã định danh instance. Không chia sẻ mật khẩu thô — chỉ tham chiếu bí mật.” |
| **Làm gì** | Mở `/partners` hai bên → cột liên kết **Đã kết nối**. |
| **PASS** | Hai chiều active. Chi tiết form: §5 và `ab-partner-link-ui.md`. |

#### Cảnh 3 — A lập phiếu xuất cho B (2 phút)

| | |
| --- | --- |
| **Nói gì** | “Thủ kho A tạo phiếu xuất liên DN (partner transfer). Phiếu còn draft/chờ duyệt — chưa trừ tồn.” |
| **Làm gì** | A → `/trading/partner-outbound` (hoặc issues) → chọn Partner B, số lượng (vd. 5) → lưu / gửi duyệt. |
| **PASS** | Có số phiếu (vd. `GI-…`), trạng thái chờ duyệt (`pending_approval`). |

#### Cảnh 4 — Duyệt xuất (2 phút)

| | |
| --- | --- |
| **Nói gì** | “Xuất liên DN cần người có quyền duyệt — chứng minh quy trình, không bấm đại.” |
| **Làm gì** | A → `/trading/approvals` → **Duyệt** phiếu vừa tạo. |
| **PASS** | Phiếu chuyển sang đã duyệt (`approved`). |

#### Cảnh 5 — Confirm xuất kho (2 phút)

| | |
| --- | --- |
| **Nói gì** | “Confirm mới là ‘xuất thật’: trừ tồn A và gửi thông báo nghiệp vụ sang B.” |
| **Làm gì** | A mở lại phiếu → **Confirm**. (Tuỳ UI: xác nhận gửi thông báo nhận hàng.) |
| **PASS** | Tồn A giảm; trạng thái `confirmed`. |

#### Cảnh 6 — B nhận thông báo & đối chiếu (3 phút)

| | |
| --- | --- |
| **Nói gì** | “B đã ‘nghe’ thấy chuyến hàng. Nhưng cộng tồn chỉ khi người B xác nhận số thực nhận — tránh tin nhắn ảo.” |
| **Làm gì** | B → **`/trading/receivings/create`** → chọn thông báo từ A → nhập số thực nhận → tạo phiếu → **Confirm**. |
| **Lưu ý** | `/trading/inbound` chỉ hiện phiếu **đã tạo**; thông báo chờ nhận nằm ở màn **Tạo receiving**. |
| **PASS** | B có phiếu nhận (`RC-…`); tồn B tăng theo số actual. |

#### Cảnh 7 — Nhìn lại truy xuất / ý nghĩa (2 phút) — tuỳ chọn

| | |
| --- | --- |
| **Nói gì** | “Cùng một lô: xuất từ A, nhận ở B — lịch sử gắn chứng từ, sẵn sàng cho QR/passport khi công bố.” |
| **Làm gì** | A hoặc B mở `/trace` (hoặc màn lô liên quan); nếu có AI: hỏi nhanh lịch sử lô (chỉ đọc, không tự confirm). |
| **PASS** | Thấy chuỗi sự kiện / chứng từ liên quan lô demo. |

```mermaid
flowchart TB
  subgraph story ["Câu chuyện demo"]
    S1["1. A có tồn theo lô"]
    S2["2. A xuất cho B - chờ duyệt"]
    S3["3. Duyệt rồi Confirm - trừ tồn A"]
    S4["4. B tạo nhận hàng - Confirm actual"]
    S5["5. Hai bên truy xuất cùng lô"]
    S1 --> S2 --> S3 --> S4 --> S5
  end
```

### 7.5. Bảng PASS / FAIL cho khán giả

In hoặc chiếu bảng này; đánh dấu khi demo:

| Bước | Câu hỏi kiểm | PASS |
| --- | --- | --- |
| Login | Vào được A và B? | ☐ |
| Tồn A | Có lô + số lượng trước xuất? | ☐ |
| Liên kết | Partners = Đã kết nối? | ☐ |
| Duyệt | Approvals hiện phiếu và duyệt OK? | ☐ |
| Confirm A | Tồn A giảm sau confirm? | ☐ |
| Nhận B | Tạo được receiving từ thông báo? | ☐ |
| Confirm B | Tồn B tăng đúng actual? | ☐ |
| (Tuỳ chọn) Trace | Thấy lịch sử lô xuyên chứng từ? | ☐ |

### 7.6. Script nói mẫu (điều phối viên)

> “Nexora không phải một app bán hàng đơn lẻ. Đây là **nền tảng mỗi doanh nghiệp tự chạy và giữ DB riêng**, nhưng các DN có thể **liên thông lô hàng** giống chuỗi cung ứng thật.  
> Hôm nay Công ty A xuất một lô sang Công ty B. Các bạn sẽ thấy: lập phiếu → duyệt → xuất → bên kia nhận và đối chiếu.  
> Điểm then chốt: **hai database tách biệt**; chỉ trao đổi thông tin được phép qua kết nối đã thống nhất.  
> AI nếu có chỉ hỗ trợ tìm hiểu hoặc soạn nháp — **người vẫn là người quyết định**.”

### 7.7. Biến thể & mở rộng (khi có thời gian)

| Biến thể | Thêm gì | Phù hợp |
| --- | --- | --- |
| **Rút gọn 5 phút** | Bỏ cảnh 1–2 nếu đã seed sẵn; chỉ xuất → duyệt → nhận | Pitch ngắn |
| **SoD nghiêm** | Người tạo ≠ người duyệt (staff + approver) | Hội đồng / audit |
| **A→B→C** | Thêm instance C; B xuất tiếp một phần | AC-07 xuyên 3 DN |
| **Sự cố nhận thiếu** | B nhận actual < sent + ghi lý do | Minh họa đối chiếu |
| **QR / public** | Sau bán lẻ / passport | Người tiêu dùng xem nguồn gốc |

Chi tiết kỹ thuật mở rộng: [`ab-goods-flows.md`](../../deploy/scenarios/ab-goods-flows.md), [`tutorial-ab-connect.md`](../../deploy/scenarios/tutorial-ab-connect.md).

### 7.8. Bạn muốn tham gia dự án / dùng thử?

| Bạn là… | Bắt đầu từ đâu |
| --- | --- |
| **Người dùng nghiệp vụ** | Clean install [`README.md`](../../README.md) → §5 liên kết → chạy §7.4 |
| **QA / tester** | Checklist §7.5 + ma trận [`two-enterprise-ab.md`](../../deploy/scenarios/two-enterprise-ab.md) |
| **Dev / contributor** | [`AGENTS.md`](../../AGENTS.md) + plan module [`documents/plans/`](../plans/) |
| **Người thuyết trình** | §2 USP + §7.1–§7.6 (không cần đọc hết ADR) |

Nguyên tắc khi tham gia code/demo: một instance = một DN; không giả định DB chung; không để AI confirm thay người.

---

## 8. Mục tiêu phát triển sau MVP

Định hướng dài hạn (đề xuất Chương 2+; **không** mở rộng phạm vi MVP hiện tại):

| Hướng | Nội dung dự kiến |
| --- | --- |
| Truy xuất & tuân thủ | Thu hồi đa cấp, QC nhiều bước, chứng từ/evidence phong phú hơn, chuẩn hóa định danh (GS1 / TCVN khi phù hợp) |
| Chuỗi cung ứng | Topology A→B→C ổn định production, chính sách chia sẻ fine-grained, giám sát delivery/SLO |
| ERP mở rộng | Tài chính/công nợ, CRM nhẹ, POS đầy đủ hơn, sản xuất/BOM — từng gói có plan riêng |
| Workflow | Workflow Builder / nhiều quy trình phê duyệt ngoài goods-issue mẫu |
| AI | Phân tích rủi ro sâu hơn, giải thích evidence-based; vẫn **không** tự confirm |
| Vận hành | Backup/restore chuẩn hóa, quan sát (Prometheus/Grafana), hardening bảo mật, SPDX/license CI đầy đủ |
| DX-OS / DX-Lab | Hoàn thiện lõi headless + workspace H-P-D-I tách runtime khỏi ERP |
| Cộng đồng | Đóng góp module, tài liệu clean-install, bản phát hành có tag |

Nguyên tắc giữ nguyên sau MVP: self-hosted single-org; federation không DB chung; AI chỉ hỗ trợ; confirm tường minh.

---

## 9. Bản đồ tài liệu liên quan

| Tài liệu | Vai trò |
| --- | --- |
| [`SOURCE_OF_TRUTH.md`](../referents/SOURCE_OF_TRUTH.md) | Ưu tiên tài liệu |
| [`ACCEPTANCE_MVP.md`](../referents/ACCEPTANCE_MVP.md) | AC-01…AC-13 |
| [`ARCHITECTURE.md`](../../ARCHITECTURE.md) | Kiến trúc tổng |
| [`documents/plans/`](../plans/) | Plan từng module |
| [`deploy/README.md`](../../deploy/README.md) | Deploy / Compose |
| [`tutorial-ab-connect.md`](../../deploy/scenarios/tutorial-ab-connect.md) | Tutorial A↔B |
| [`ab-partner-link-ui.md`](../../deploy/scenarios/ab-partner-link-ui.md) | Form liên kết UI |
| [`two-enterprise-ab.md`](../../deploy/scenarios/two-enterprise-ab.md) | Ma trận kịch bản 2 DN |
| [`ab-goods-flows.md`](../../deploy/scenarios/ab-goods-flows.md) | Luồng hàng chi tiết |
| [`ADR 0021`](../adr/0021-partner-link-internet-url-uuid.md) | URL + UUID liên kết |
| [`documents/nexora/Nexora - NEU.OPUS5.5.md`](../nexora/Nexora%20-%20NEU.OPUS5.5.md) | Đề xuất đầy đủ |

---

## Tóm tắt một trang

1. **USP:** OSS self-hosted + Private DB + truy xuất gắn nghiệp vụ + federation có kiểm soát + duyệt quy trình + AI draft-only.  
2. **MVP:** M01–M04 + AI01 cơ bản; đạt AC-01…AC-13 và ràng buộc OLP lõi headless.  
3. **Kết nối A↔B:** hai stack → M2M/UI link → URL worker-reachable + trust id khớp → Kiểm tra liên kết.  
4. **Xuất sang B:** duyệt → confirm A → outbox delivered → **Receivings/create** trên B → confirm nhận.  
5. **Demo dễ hiểu (§7):** câu chuyện A bán lô cho B → phân vai → 7 cảnh → checklist PASS/FAIL → script nói mẫu.  
6. **Sau MVP:** mở rộng tuân thủ, ERP rộng, workflow/AI sâu hơn — không phá mô hình single-org + federation.  
