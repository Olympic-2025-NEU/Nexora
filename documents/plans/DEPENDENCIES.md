# Phụ thuộc và thứ tự xây dựng module

Phase 00–13 đã đóng; [phase-plan](../phase-plan/README.md) chỉ còn evidence/contract. Tài liệu này giữ quan hệ phụ thuộc ở cấp module khi làm tính năng mới — không xếp hàng theo gate phase.

```mermaid
flowchart LR
  Platform["Platform_DXOS"]
  M01["M01_System_Partner"]
  M02["M02_Product_Inventory"]
  M03["M03_Trading_Distribution"]
  M04["M04_Traceability_Federation"]
  AI01["AI01_AI_Support"]
  Platform --> M01
  Platform --> M02
  Platform --> M03
  Platform --> M04
  Platform --> AI01
  M01 --> M02
  M01 --> M03
  M01 --> M04
  M02 --> M03
  M03 -->|"confirm emits events"| M04
  M02 --> M04
  M02 --> AI01
  M03 --> AI01
  M04 --> AI01
```

## Thứ tự sprint đề xuất

1. `00-platform-dxos.md`
2. `M01-system-partner.md`
3. `M02-product-inventory.md`
4. `M03-trading-distribution.md`
5. `M04-traceability-federation.md`
6. `AI01-ai-support.md`

## Quan hệ cung cấp / tiêu thụ

| Module | Phụ thuộc | Cung cấp cho |
| --- | --- | --- |
| Platform | — | Tất cả |
| M01 | Platform | M02, M03, M04 (org, user, partner, connection) |
| M02 | Platform, M01 | M03 (product/lot/warehouse), M04 (định danh lô), AI01 |
| M03 | Platform, M01, M02 | M04 (sự kiện khi confirm), AI01 (draft phiếu) |
| M04 | Platform, M01, M02, M03 | AI01 (lịch sử truy xuất), AC federation |
| AI01 | Platform + API của M02/M03/M04 | Người dùng (tra cứu, draft) |

## Kịch bản demo xuyên module (A → B → C)

1. M01: ba instance, partner connection A–B và B–C.
2. M02: A tạo product + lot + warehouse, batch từ `inspect` sang `available`; không seed balance bằng SQL.
3. M03: A GoodsReceipt 20 → GoodsIssue 12 được Flowable duyệt → PartnerTransfer; B Receiving Confirmation actual 10 → GoodsIssue 6 được duyệt → transfer C; C nhận 6 → issue sale 2 được duyệt → SaleRecord.
4. M04: sự kiện federation + QR passport xuyên chuỗi.
5. AI01: hỏi lịch sử lô; tạo draft phiếu trên một instance.
