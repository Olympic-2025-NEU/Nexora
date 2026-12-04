# NEXORA — PLAN ĐỊNH VỊ LẠI & ĐỒNG BỘ TÀI LIỆU (cho AI Agent)

> Vị trí: `documents/plans/REPOSITIONING-PLAN.md`
> Loại công việc: **chỉ tài liệu (docs-only)**. Không sửa code, schema, migration, cấu hình deploy.
> Hạn cứng: kho mã nguồn được chấm **07–09/12/2026**, trình diễn chung kết **10/12/2026**. Ngày lập plan: 04/12/2026.

---

## 0. Cách dùng file này

Bạn là Agent làm việc theo `AGENTS.md` / Global Development Instructions của Nexora. File này là **nhiệm vụ cụ thể** cho đợt đồng bộ định vị. Khi có xung đột, thứ tự ưu tiên vẫn là: yêu cầu hệ thống/bảo mật → kiến trúc đã duyệt → quy ước repo → file này → sở thích chung.

Quy tắc bất biến cho đợt này:

1. **Inspect trước, viết sau.** Mọi khẳng định về trạng thái (đã có / một phần / chưa có) phải kiểm chứng bằng đọc code, test, compose, ADR thật trong repo. Không suy đoán, không bịa file/API/cột.
2. **Không claim quá mức.** Không viết "tuân thủ EPCIS 2.0", "bất biến tuyệt đối", "đã liên thông qua Internet", "đã nghiệm thu H-P-D-I" nếu repo không chứng minh được.
3. **Không xóa bằng chứng lịch sử.** `documents/phase-plan/` và `evidence/` là hồ sơ truy vết: **chuyển/liên kết/ghi chú**, không xóa, không viết lại nội dung gốc.
4. **Không bỏ chức năng, không đổi kiến trúc.** Định vị lại là thay đổi cách mô tả, không phải thay đổi sản phẩm.
5. **Chỗ nào thiếu thông tin → ghi vào mục "Câu hỏi mở" (§10) và hỏi người dùng**, không tự điền.
6. Làm trên nhánh `docs/positioning-alignment`, commit theo Conventional Commits (`docs: ...`). Không push trực tiếp `main`/`develop`, không viết lại lịch sử chung.
7. Báo cáo cuối theo định dạng 6 mục của Global Instructions §10 (Objective, Analysis, Implementation, Validation, Impact, Remaining Issues). Chỉ ghi "đã kiểm tra" cho lệnh thực sự đã chạy.

---

## 1. Đọc lại bài toán (tóm tắt để căn chỉnh)

### 1.1 Cuộc thi
- OLP Phần mềm nguồn mở 2026, chủ đề **DX-OS Open-Core**. Chấm 100 điểm: **50 PoF** (chấm trên kho mã, trước chung kết) + **50 sản phẩm** (nguyên gốc, hoàn thiện, thân thiện, phát triển bền vững, trình diễn/cộng đồng — mỗi mục 10).
- Đề yêu cầu: lõi **headless** (Tầng 1) với bốn dịch vụ **Identity/SSO, API Gateway, dữ liệu cấu trúc/phi cấu trúc, Workflow**; ít nhất một ứng dụng H-P-D-I (Tầng 2); ứng dụng nghiệp vụ ở Tầng 3.
- Bốn nguyên lý kỹ thuật của đề: (i) tách vòng đời/tốc độ dữ liệu, (ii) hội tụ IT–OT, (iii) quản trị dữ liệu thế hệ mới (phả hệ, nguồn gốc, chất lượng), (iv) Zero-Trust + GitOps.
- PoF cần đạt (xem thể lệ): kho công khai có web viewer; giấy phép OSI trong **từng tệp** + bản toàn văn + thông báo mục đích; có release gắn phiên bản (định dạng mở); build từ mã nguồn có hướng dẫn, cấu hình được, chạy được ngoài thư mục nguồn; thông tin thư viện đính kèm, không sửa mã bundle; README, CHANGELOG, bug tracker.

### 1.2 Định vị mới (quyết định từ buổi góp ý, là nguồn chân lý cho đợt này)
Nexora **không** được giới thiệu là "hệ thống ERP". Nexora là:

> **Nền tảng mã nguồn mở giúp các doanh nghiệp trong cùng chuỗi cung ứng truy xuất nguồn gốc hàng hóa liên doanh nghiệp. Mỗi doanh nghiệp tự vận hành và giữ cơ sở dữ liệu riêng; đối tác trao đổi sự kiện truy xuất qua API có xác thực. Phần quản lý sản phẩm, lô, kho, chứng từ là nguồn sinh dữ liệu truy xuất.**

Hai điểm khác biệt phải xuất hiện ngay câu đầu mọi tài liệu giới thiệu:
1. **Private Database** — dữ liệu của doanh nghiệp nào do doanh nghiệp đó giữ (một instance = một PostgreSQL).
2. **Inter-enterprise** — liên thông truy xuất giữa các doanh nghiệp bằng sự kiện có xác thực, không dùng chung database.

Thị trường ngách mục tiêu: **chuỗi cung ứng nông sản xuất khẩu** (hợp tác xã/đầu chuỗi → nhà phân phối/xuất khẩu → bán lẻ/nhập khẩu), nơi truy xuất là bắt buộc hoặc có giá trị cao. Cạnh tranh: tem QR/nền tảng tập trung (bắt giao dữ liệu cho bên thứ ba) và ERP đơn doanh nghiệp (không liên thông). Lợi thế: mã nguồn mở + liên doanh nghiệp + tự triển khai cho SME.

### 1.3 Hiện trạng đã xác nhận từ nhóm (dùng làm baseline, vẫn phải đối chiếu code)
- Trao đổi hàng giữa các instance **đang chạy qua mạng Docker nội bộ**; public domain/endpoint qua Internet là **hướng tiếp theo**.
- Repo **không** có claim/compliance EPCIS 2.0; chữ "Epics" trong BRD chỉ là backlog.
- Bảo vệ dữ liệu hiện có (chống qua API/vai trò ứng dụng, **không** chống chủ sở hữu DBA):
  - Trigger bất biến chứng từ/lô đã confirmed; `trace_event` không UPDATE/DELETE.
  - `audit_log`, `stock_movement`: runtime chỉ INSERT/SELECT.
  - Hash JCS + SHA-256 (trace, federation inbox, file, approval line snapshot).
  - Liên doanh: OIDC M2M; xung đột hash → 409; `partner_asserted` ≠ `local_verified`.
  - File: checksum mismatch → fail-closed.
  - **Giới hạn:** chủ Postgres (owner/superuser) có thể `DISABLE TRIGGER`, sửa qty + hash cùng lúc, hoặc sửa `stock_balance`/audit; hash cùng DB nên không tự chứng minh "không bị đục" nếu không có neo ngoài DB. MVP chưa có Vault/HSM/WORM.
- DX-Lab là một **Operations Workspace tầng 2** thể hiện cả 4 không gian H-P-D-I (không phải 4 sản phẩm riêng), gọi lõi qua gateway (ADR 0010, G11):
  - H: `/work`, `/profile`, `/members`, `/partners`
  - P: `/operations/*`, `/work/approvals`
  - D: `/data/inventory`, `/data/lots…`, `/data/impact…`, `/passport/[token]`
  - I: `/assistant` (`/ai/chat`, `/ai/draft`, `/ai/draft/create`; không tự confirm)
  - Mức thể hiện: UI + smoke HTTP A/B/C phủ 4 vùng; Chrome Staff A đã chạy qua H/P/D/I. **G11 vẫn mở** (chưa đóng rehearsal thủ công: Admin/Approver/Receiver đa actor, A→B→C trên trình duyệt, QR điện thoại, screen reader đầy đủ).

---

## 2. Nguồn cần đọc trước khi sửa (Bước 0 — Inspect)

Đọc và ghi lại phát hiện (không sửa gì ở bước này):

| Nhóm | Đường dẫn |
|---|---|
| Luật Agent | `AGENTS.md`, Global Development Instructions, `.cursor/rules/` |
| Giới thiệu | `README.md`, `documents/guides/NEXORA-PRODUCT-AND-CONNECT-GUIDE.md` |
| Kiến trúc | `ARCHITECTURE.md`, `documents/adr/` (đặc biệt ADR 0010), `documents/referents/` |
| Ràng buộc thi | `documents/referents/OLP_2026_ALIGNMENT.md`, `documents/referents/ACCEPTANCE_MVP.md` |
| Kế hoạch | `documents/plans/`, `documents/phase-plan/` (chỉ đọc), `documents/phase-plan/evidence/known-limitations.md` |
| Đề xuất | `documents/nexora/` (Chương 6 MVP, Chương 7 kiến trúc/stack) |
| Pháp lý | `LICENSE`, `NOTICE`, `package.json`, scripts `check:spdx`, `check:licenses` |
| Release | `CHANGELOG.md`, tag/release trên GitHub, `.github/` |
| Hạ tầng | `deploy/README.md`, `deploy/compose.yml`, `deploy/instances/*.env.example` |
| Mô hình sự kiện | schema/Prisma của `trace_event`, hợp đồng federation (D05/D08), four principles (D11) |

Đầu ra Bước 0: một bảng **"Claim ↔ Bằng chứng"** (file/test/ADR chứng minh) cho từng trạng thái ở §1.3 và cho mọi claim hiện có trong README. Claim không có bằng chứng → hạ cấp trạng thái hoặc đưa vào §10.

---

## 3. Nhãn trạng thái dùng thống nhất

Mọi tính năng/nguyên lý được nêu trong tài liệu phải mang đúng một nhãn:

| Nhãn | Nghĩa | Điều kiện |
|---|---|---|
| ✅ Đã có | Chạy được, có test/smoke/bằng chứng trong repo | Dẫn tới file/test |
| 🟡 Một phần | Có lõi nhưng thiếu phạm vi/xác minh | Nêu rõ phần thiếu |
| 🧭 Roadmap | Chưa làm, có kế hoạch | Có ID roadmap ở §6 |
| ⛔ Ngoài phạm vi | Chủ động không làm | Nêu lý do |

Không dùng cụm "đích" lẫn lộn với trạng thái; thay bằng nhãn trên.

---

## 4. Sổ đăng ký lệch nội dung (Drift Register) cần sửa

| # | Vị trí | Hiện trạng (lệch) | Hành động |
|---|---|---|
| D1 | `README.md` dòng giới thiệu | "Nền tảng ERP nguồn mở…" — dẫn bằng từ khóa ERP | Viết lại theo §1.2 (mẫu ở Phụ lục A). ERP chỉ là mô tả vai trò của M02/M03 |
| D2 | `AGENTS.md`, Global Instructions §1–2 ("ERP system", "single-enterprise ERP") | Định vị cũ; Agent sẽ tiếp tục viết "ERP" | Cập nhật mô tả sản phẩm sang định vị mới. **Giữ nguyên** mọi quy tắc kiến trúc/bảo mật/DB. Đề xuất thay đổi cho người dùng duyệt trước khi commit nếu đây là file "approved architecture" |
| D3 | URL & nhánh | README trỏ `Olympic-2025-NEU/Nexora`, nhánh `phase-13`; repo thi là `Olympic-NEU/Nexora` | Hỏi người dùng URL chuẩn (§10-Q1). Thống nhất **một** URL ở README, lệnh clone, "source offer" AGPL, CHANGELOG, `package.json` (nếu có). Lệnh clone dùng **tag release**, không dùng nhánh phase |
| D4 | Liên doanh qua Internet | README/guide có thể mô tả liên thông như đã chạy trên Internet | Ghi rõ: hiện 🟡 chạy trên mạng Docker nội bộ; Internet/public domain là 🧭 Roadmap R1 |
| D5 | Truy xuất ↔ chuẩn | Không nhắc GS1 EPCIS 2.0 | Thêm mục mô hình sự kiện + ánh xạ EPCIS (D-NEW-1). Nhãn: 🧭 Roadmap (không claim tuân thủ) |
| D6 | API Gateway | Chỉ xuất hiện trong bảng stack (APISIX) | Nêu rõ vai trò API Gateway (biên mạng, xác thực, Zero-Trust) trong phần kiến trúc README và ARCHITECTURE |
| D7 | Cơ chế tin cậy | Mô tả "audit, outbox" chung chung; dễ bị đọc là "bất biến tuyệt đối" | Thêm `TRUST-AND-LIMITS.md` (D-NEW-2) và liên kết từ README. Dùng đúng giới hạn ở §1.3 |
| D8 | "Phạm vi MVP"/"đích" | Nhiều mục ghi "(đích)" (DX-Lab, core-data, QR/Passport) không rõ đã có hay chưa | Áp nhãn §3 sau khi đối chiếu code; sửa thứ tự: Đã có → Một phần → Roadmap |
| D9 | "Trạng thái hiện tại" | Nói nhiều về Phase 00–13, "không còn lộ trình phase", `Pxx-Tyy`, `*-PLAN.md` — nội dung nội bộ làm loãng giá trị | Rút còn 3–4 dòng + link tới `phase-plan/README.md`. Chuyển phần quy trình nội bộ sang `AGENTS.md`/`CONTRIBUTING.md` |
| D10 | Khối "Cấu trúc thư mục (đích)" dài + `.cursor/` trong README | Người đọc mới/giám khảo không cần ở trang đầu | Rút gọn còn cây 2 cấp; chi tiết dời sang `ARCHITECTURE.md`/`FOLDER_STRUCTURE.md` |
| D11 | Bốn nguyên lý của đề | Chưa có bảng trạng thái | Thêm bảng trạng thái (D-NEW-4) ở `OLP_2026_ALIGNMENT.md` và tóm tắt trong README |
| D12 | DX-Lab H-P-D-I | Mức thể hiện chưa rõ; G11 mở | Ghi đúng: UI + smoke HTTP phủ 4 vùng; G11 rehearsal thủ công còn mở. Liệt kê phần còn mở |
| D13 | SSO | Chưa có lập luận vì sao dùng | Thêm đoạn lý do (phân quyền vai trò, nền M2M giữa instance, yêu cầu đề) vào ARCHITECTURE/ALIGNMENT |
| D14 | Lựa chọn công nghệ | Chưa có "vì sao" cho PostgreSQL, Next.js modular monolith, APISIX, Keycloak, Flowable | Thêm bảng "Lý do chọn công nghệ" dựa trên **ADR có thật**; chỗ chưa có ADR ghi vào §10, không tự bịa lý do |
| D15 | Giá trị cho từng đối tượng | Chưa nêu ai trả tiền/ai hưởng lợi | Thêm `documents/guides/VALUE-AND-MARKET.md` (D-NEW-5), dùng nội dung §7 |
| D16 | PoF | Chưa chắc đạt đủ | Chạy checklist §9, sửa lỗi tài liệu/cấu hình tài liệu; lỗi thuộc code/release → báo người dùng |
| D17 | `known-limitations.md` | Có thể lệch với README | Đối chiếu hai chiều; README phải **không** hứa hơn `known-limitations.md` |
| D18 | `private: true` + câu giải thích trong README | Gây nhầm lẫn về tính công khai của kho | Giữ khai báo, rút câu giải thích về một dòng chú thích hoặc dời sang NOTICE/CONTRIBUTING |

---

## 5. Tài liệu cần bổ sung (D-NEW)

Mỗi tài liệu ngắn, có nhãn trạng thái §3, có link từ README.

**D-NEW-1 — `documents/guides/EVENT-MODEL-AND-EPCIS.md`**
- Mô tả mô hình `trace_event` hiện tại theo 5 câu hỏi **Ai / Cái gì / Ở đâu / Khi nào / Tại sao**.
- Bảng ánh xạ từng trường `trace_event` → chiều EPCIS 2.0 (what/when/where/why/who; loại sự kiện ObjectEvent/TransformationEvent/AggregationEvent/TransactionEvent nếu áp dụng) → trạng thái (ánh xạ trực tiếp / cần bổ sung / không áp dụng).
- Nêu rõ: **chưa tuyên bố tuân thủ**; lộ trình export/import EPCIS 2.0 (R2).
- Chỉ đọc trường có thật trong schema. Không đoán tên cột.

**D-NEW-2 — `documents/guides/TRUST-AND-LIMITS.md`** (ba tầng)
1. *Đã có:* các cơ chế ở §1.3 (dẫn file/test chứng minh).
2. *Giới hạn thừa nhận:* chủ sở hữu Postgres có thể vô hiệu trigger, sửa dữ liệu + hash; hash cùng DB; chưa có Vault/HSM/WORM.
3. *Hướng khắc phục:* neo hash ngoài DB (R3), chữ ký số theo khóa doanh nghiệp (R4), WORM/backup bất biến (R5), so sánh phương án blockchain vs neo ngoài có chọn lọc (chi phí cho SME).
- Có mục "Trả lời nhanh: Vì sao chưa dùng Blockchain?".

**D-NEW-3 — `ROADMAP.md`** (gốc repo) — theo §6.

**D-NEW-4 — Bảng bốn nguyên lý** trong `OLP_2026_ALIGNMENT.md`: (i) tách vòng đời dữ liệu, (ii) IT–OT, (iii) quản trị dữ liệu/phả hệ, (iv) Zero-Trust/GitOps → cột *Đã có / Một phần / Roadmap* kèm bằng chứng và ID roadmap.

**D-NEW-5 — `documents/guides/VALUE-AND-MARKET.md`**
- Ngách: nông sản xuất khẩu. Giải bài toán "con gà – quả trứng": vì sao đầu chuỗi dùng được dù đối tác chưa dùng (giá trị cục bộ: kho, lô, chứng từ, hồ sơ cho nhà nhập khẩu).
- Bảng "Ai trả công — Ai hưởng lợi" theo từng vai (đầu chuỗi, phân phối, bán lẻ/nhập khẩu, người tiêu dùng).
- So sánh: ERP đơn doanh nghiệp / tem QR – nền tảng truy xuất tập trung / Nexora (theo: ai giữ dữ liệu, liên thông, mã nguồn mở, tự triển khai).
- Nếu trích văn bản pháp luật: **chỉ trích khi đã xác minh số hiệu và nội dung từ nguồn chính thống** (biên bản ghi "Nghị định 372/2026" có thể sai do chép tay; xem §10-Q5).

**D-NEW-6 — `docs/` hoặc mục trong README: "Demo script"** một luồng A→B→C (§8) kèm chuẩn bị môi trường và phương án dự phòng.

---

## 6. Roadmap (đặc tả để Agent soạn `ROADMAP.md`)

Quy tắc soạn:
- Mỗi mục có: **ID, tên, lý do (vì sao quan trọng với bài toán), trạng thái hiện tại, phụ thuộc, tiêu chí hoàn thành (kiểm chứng được), loại việc (tài liệu / cần code-có phê duyệt)**.
- Chia **Gần (trước/quanh chung kết)** — **Tiếp theo** — **Sau**. Không hứa ngày cụ thể cho việc chưa có owner.
- Việc cần code/schema/hạ tầng chỉ **ghi vào roadmap**, không tự triển khai trong đợt docs-only này.

| ID | Hạng mục | Lý do | Trạng thái | Nhóm |
|---|---|---|---|---|
| R0 | Đóng G11 rehearsal thủ công (đa actor, A→B→C browser, QR điện thoại, screen reader) | Chứng minh "hoàn thiện" & "thân thiện" | 🟡 | Gần |
| R1 | Liên thông qua Internet: public domain, TLS, endpoint url giữa các instance | Biến "liên doanh nghiệp" từ mô phỏng thành thực tế | 🧭 (hiện mạng Docker nội bộ) | Tiếp theo |
| R2 | Ánh xạ & export/import GS1 EPCIS 2.0 | Chuẩn trao đổi sự kiện; câu hỏi giám khảo chắc chắn gặp | 🧭 (có bảng ánh xạ ở D-NEW-1) | Gần (tài liệu) / Tiếp theo (code) |
| R3 | Neo hash ra ngoài DB (đối tác giữ gốc hash / đóng dấu thời gian / sổ cái bất biến) | Khắc phục giới hạn "hash cùng DB" | 🧭 | Tiếp theo |
| R4 | Chữ ký số theo khóa của từng doanh nghiệp (Vault/HSM nếu cần) | Tính chống chối bỏ giữa các bên | 🧭 | Tiếp theo |
| R5 | WORM / sao lưu bất biến / hardening quyền DBA | Giảm rủi ro chủ DB sửa lịch sử | 🧭 | Sau |
| R6 | Hội tụ IT–OT: cảm biến chuỗi lạnh giả lập → sự kiện truy xuất (gắn EPCIS) | Nguyên lý (ii) của đề | 🧭 hoặc 🟡 nếu đã có phần | Sau |
| R7 | Tách vòng đời dữ liệu nóng/lạnh (lakehouse/lưu trữ lịch sử) | Nguyên lý (i) của đề | Đối chiếu code rồi gán nhãn | Sau |
| R8 | Zero-Trust + GitOps: xác thực tại gateway, ký image, CI/CD build/publish image | Nguyên lý (iv) | Đối chiếu code rồi gán nhãn | Tiếp theo |
| R9 | Landing page + kênh thử nghiệm/phản hồi cộng đồng | Điểm "thu hút cộng đồng", tính ứng dụng | 🧭 | Gần (nếu kịp) |
| R10 | Mở rộng ngành/đối tác pilot (nông sản xuất khẩu) | Ngách thị trường, kiểm chứng giá trị | 🧭 | Sau |

Gán nhãn thực cho R6–R8 **chỉ sau Bước 0** (có thể một phần đã tồn tại).

---

## 7. Nội dung giá trị & thị trường (nguyên liệu cho D-NEW-5)

- **Đầu chuỗi (hợp tác xã/nông hộ):** quản lý lô, kho, chứng từ; xuất hồ sơ nguồn gốc cho nhà nhập khẩu → giá trị cục bộ, không phụ thuộc đối tác đã dùng chưa.
- **Nhà phân phối/xuất khẩu:** nhận–xuất theo lô, xác nhận nhận hàng (Receiving Confirmation), nối chuỗi mà không giao DB.
- **Bán lẻ/nhập khẩu:** ghi nhận bán theo lô, phát hành QR/Passport, trả lời truy vết nhanh khi có sự cố.
- **Người tiêu dùng:** tra cứu thông tin được phép công bố qua Passport; dữ liệu nhạy cảm (giá vốn, tồn kho nội bộ) bị che.
- **Chủ quyền dữ liệu:** mỗi doanh nghiệp giữ DB của mình (đáp ứng tinh thần "chủ quyền số" của đề).
- **Giải thích khác biệt với đề thi về đa thuê ước (multi-tenancy):** Nexora chủ động chọn cô lập theo instance (một doanh nghiệp = một bản cài = một PostgreSQL) thay vì nhiều đơn vị dùng chung một DB; nêu lý do chủ quyền dữ liệu. Ghi rõ tại ALIGNMENT để tránh bị đọc là thiếu yêu cầu.

---

## 8. Kịch bản demo (nguyên liệu, chỉ mô tả những gì **đã chạy**)

Một luồng liền mạch, 3 instance A→B→C, dữ liệu mẫu là lô nông sản xuất khẩu:

1. Đăng nhập SSO với hai vai trò (Staff, Approver) → [H].
2. A tạo lô + phiếu xuất cho B; phê duyệt tại `/work/approvals` → [P].
3. B nhận hàng + Receiving Confirmation; xuất một phần cho C. ("Nhận message ≠ nhận đủ hàng".)
4. C ghi nhận bán theo lô, phát hành QR; mở `/passport/[token]` (thông tin công bố; che giá vốn/tồn nội bộ) → [D].
5. Timeline lô A→C với nhãn `partner_asserted` / `local_verified`.
6. Thử sửa chứng từ đã confirm → trigger từ chối; gửi lại sự kiện hash khác → 409 (chỉ demo nếu đã kiểm chứng chạy ổn).
7. `/assistant`: tra cứu lô và tạo phiếu nháp; con người xác nhận → [I].

Lưu ý cần ghi trong tài liệu demo: ba instance chạy độc lập trên cùng một máy/mạng Docker; yêu cầu RAM trống ≥ 8 GiB (một instance) / ≥ 12 GiB (A+B+C); phải có video dự phòng. Bước nào chưa kiểm chứng chạy được thì **loại khỏi kịch bản** và ghi vào §10.

---

## 9. Loại bỏ phần thừa — quy tắc

**Được phép:** rút gọn, gộp, di chuyển (kèm link), đổi tên tiêu đề cho rõ.
**Không được:** xóa evidence/phase-plan, xóa ADR, xóa tài liệu có người khác liên kết đến mà chưa cập nhật link, xóa chức năng được mô tả là "đã có".

Cần dọn:
1. README: rút phần Phase 00–13/`Pxx-Tyy`/`*-PLAN.md`/`.cursor` xuống tối đa vài dòng cuối + link.
2. README: rút cây thư mục "đích" còn 2 cấp; chi tiết sang ARCHITECTURE/FOLDER_STRUCTURE.
3. Trùng lặp nội dung giữa README ↔ `NEXORA-PRODUCT-AND-CONNECT-GUIDE.md` ↔ ARCHITECTURE: giữ nguồn chuẩn ở một nơi, nơi khác chỉ tóm tắt + link.
4. Cụm từ lệch: "ERP" ở vị trí dẫn dắt; "đích" mơ hồ; câu khẳng định không có bằng chứng.
5. Sau khi di chuyển/đổi tên: chạy kiểm tra link tương đối (xem §11) và sửa toàn bộ link gãy.

Thứ tự README đề xuất sau khi dọn:
1. Tên + câu định vị (2 điểm khác biệt)
2. Vấn đề → cách Nexora tiếp cận (bảng ngắn)
3. Kịch bản A→B→C (một sơ đồ/đoạn)
4. Kiến trúc ngắn (Tầng 1/2/3 theo DX-OS; nêu rõ API Gateway, SSO, dữ liệu, Workflow)
5. Trạng thái & giới hạn (bảng nhãn §3) + link TRUST-AND-LIMITS
6. Roadmap (tóm tắt) + link ROADMAP.md
7. Bắt đầu nhanh (build từ mã nguồn, Docker Compose, từ tag release)
8. Tài liệu, đóng góp, bug tracker (Issues), CHANGELOG
9. Giấy phép (AGPL-3.0-only, NOTICE, source offer)
10. Phụ lục nội bộ (Phase archive, Agent rules) — cuối trang, ngắn

---

## 10. Câu hỏi mở — Agent phải hỏi người dùng, không tự điền

- **Q1.** URL repo chuẩn cho dự thi là `Olympic-NEU/Nexora` hay `Olympic-2025-NEU/Nexora`? Tag/release nào là bản nộp?
- **Q2.** Repo đã **Public** chưa (truy cập ẩn danh được)? Đã có release gắn phiên bản, định dạng mở (không `.zip/.rar`) chưa? Bug tracker (Issues) đã bật và có issue thật chưa?
- **Q3.** Danh sách trường `trace_event` hiện có (hoặc đường dẫn schema) để lập bảng ánh xạ EPCIS.
- **Q4.** QR/Passport đã chạy được trên điện thoại chưa? Bước "sửa chứng từ bị trigger từ chối" và "xung đột hash 409" đã có thể demo ổn định chưa?
- **Q5.** Văn bản pháp luật nào sẽ trích (số hiệu, nội dung chính xác từ nguồn chính thống)? Nếu chưa xác minh, **không trích**.
- **Q6.** ADR nào giải thích lựa chọn PostgreSQL, Keycloak, APISIX, Flowable, modular monolith? Chỗ nào chưa có ADR thì lý do là gì (do nhóm cung cấp)?
- **Q7.** R6/R7/R8: hiện đã có phần nào trong repo (cảm biến giả lập, lakehouse, ký image/CI)?
- **Q8.** Thay đổi `AGENTS.md`/Global Instructions (D2) có cần người dùng duyệt trước khi commit không?
- **Q9.** Quy ước SPDX/license header hiện tại và kết quả `check:spdx`, `check:licenses` gần nhất.

---

## 11. Quy trình thực hiện (theo thứ tự)

| Bước | Việc | Đầu ra |
|---|---|---|
| 0 | Đọc nguồn §2, lập bảng Claim↔Bằng chứng | Bảng đối chiếu + danh sách câu hỏi §10 gửi người dùng |
| 1 | Chốt trả lời Q1–Q9 (ít nhất Q1, Q2, Q8 trước khi sửa) | Quyết định bằng văn bản trong PR/issue |
| 2 | Tạo nhánh `docs/positioning-alignment` | Nhánh làm việc |
| 3 | Sửa D1, D3, D4, D6, D8, D9, D10, D12, D18 (README + liên kết) | Commit `docs(readme): …` |
| 4 | Soạn D-NEW-1…6, `ROADMAP.md`; cập nhật D2, D11, D13, D14, D17 | Commit theo từng tài liệu |
| 5 | Dọn trùng lặp (§9), cập nhật link | Commit `docs: …` |
| 6 | Chạy kiểm tra (xem bên dưới) | Kết quả lệnh thực tế |
| 7 | Báo cáo theo mẫu 6 mục | Báo cáo cuối |

**Kiểm tra (chỉ báo "đã chạy" nếu thực sự chạy):**
- `npm run check:spdx`, `npm run check:licenses`, `npm run lint`, `npm test` — để chắc chắn đợt docs không làm vỡ gate.
- Kiểm tra link tương đối giữa các file Markdown (công cụ có sẵn trong repo hoặc script tạm không commit).
- Rà soát từ khóa cấm (Phụ lục B) bằng tìm kiếm văn bản trong toàn repo (trừ `phase-plan/`, `evidence/`).
- Đọc chéo README ↔ `known-limitations.md` ↔ `TRUST-AND-LIMITS.md` để chắc không có mâu thuẫn.

**Lịch gợi ý:** 04–05/12 Bước 0–3 (ưu tiên README, URL, release, Issues, license); 06–07/12 Bước 4–5; 08/12 Bước 6–7; 09/12 chỉ sửa lỗi nhỏ. Mọi thay đổi trước **07/12** (bắt đầu chấm kho) quan trọng nhất cho 50 điểm PoF.

---

## 12. Tiêu chí hoàn thành (Definition of Done)

- [ ] README mở đầu bằng định vị mới, nêu 2 điểm khác biệt, **không** dẫn bằng "ERP".
- [ ] Một URL repo duy nhất, nhất quán; lệnh clone dùng tag release.
- [ ] Mọi tính năng/nguyên lý trong README có nhãn §3 và khớp bằng chứng.
- [ ] Có `TRUST-AND-LIMITS.md`, `EVENT-MODEL-AND-EPCIS.md`, `VALUE-AND-MARKET.md`, `ROADMAP.md`, bảng bốn nguyên lý.
- [ ] Không còn claim EPCIS/bất biến tuyệt đối/Internet liên thông không có bằng chứng.
- [ ] Nêu rõ API Gateway, SSO (có lý do), và lý do cô lập theo instance so với "đa thuê ước" của đề.
- [ ] Roadmap R0–R10 có nhãn, phụ thuộc, tiêu chí hoàn thành; không hứa quá phạm vi.
- [ ] Phần thừa đã rút gọn/di chuyển, không xóa evidence; link không gãy.
- [ ] Checklist PoF: repo công khai + web viewer; LICENSE toàn văn + header từng tệp + thông báo mục đích; release gắn phiên bản định dạng mở; hướng dẫn build + cấu hình trước build + chạy ngoài thư mục nguồn; thông tin thư viện/bundling; README, CHANGELOG, Issues.
- [ ] Báo cáo cuối đúng mẫu §10 Global Instructions, nêu việc **chưa** làm và câu hỏi còn mở.

---

## Phụ lục A — Mẫu mở đầu README

> # Nexora
> **Nền tảng mã nguồn mở giúp các doanh nghiệp trong cùng chuỗi cung ứng truy xuất nguồn gốc hàng hóa liên doanh nghiệp.** Mỗi doanh nghiệp tự vận hành (self-hosted) và giữ cơ sở dữ liệu riêng; đối tác trao đổi sự kiện truy xuất với nhau qua API có xác thực, đi qua API Gateway. Phần quản lý sản phẩm, lô, kho và chứng từ là nguồn sinh ra dữ liệu truy xuất.
>
> Mô hình sự kiện trả lời năm câu hỏi: Ai, Cái gì, Ở đâu, Khi nào, Tại sao. Ánh xạ sang GS1 EPCIS 2.0 nằm trong lộ trình (xem `ROADMAP.md`).

Ngay sau đó là bảng nhãn trạng thái (§3) cho các năng lực chính và khối **"Giới hạn hiện tại"** gồm ba dòng: liên thông Internet (R1), neo hash ngoài DB (R3), EPCIS (R2).

## Phụ lục B — Cụm từ cấm / cần kiểm tra

| Cụm | Xử lý |
|---|---|
| "hệ thống ERP" ở câu dẫn | Thay bằng định vị §1.2 |
| "tuân thủ / chuẩn EPCIS 2.0" | Đổi thành "lộ trình ánh xạ EPCIS 2.0" |
| "bất biến tuyệt đối", "không thể sửa" | Đổi thành "chống sửa qua API/vai trò ứng dụng; xem giới hạn" |
| "liên thông qua Internet" (như đã chạy) | Đổi thành "chạy trên mạng Docker nội bộ; Internet là R1" |
| "đã nghiệm thu H-P-D-I" | Đổi thành "UI + smoke HTTP phủ 4 vùng; G11 còn mở" |
| "(đích)" không rõ nghĩa | Thay bằng nhãn §3 |
| Số hiệu văn bản pháp luật chưa xác minh | Gỡ hoặc ghi "cần xác minh" trong ghi chú nội bộ, không đưa vào tài liệu công khai |

## Phụ lục C — Mẫu báo cáo cuối (Global Instructions §10)

```
Objective:
Analysis:
Implementation:
Validation:
Impact:
Remaining Issues:
```
