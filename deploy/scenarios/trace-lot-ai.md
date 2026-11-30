# Kịch bản Trace + Lô + AI (+ P14 Invoice QR)

Topology & login: [`two-enterprise-ab.md`](./two-enterprise-ab.md).  
Hàng hoá A↔B: [`ab-goods-flows.md`](./ab-goods-flows.md).  
SoT: `phase-08-traceability.md`, `phase-10-ai.md`, `phase-14-invoice-public-trace.md`, `ui-trace-hub-spec-v1.md`, `ui-public-invoice-trace-spec-v1.md`.

## Mục tiêu

Đối chiếu chuỗi **Trading/Sales confirm → trace projector → hub ERP → passport lô → AI** trên code đã ship; và (P14) **POS fulfill → OrderTraceToken → `/trace/{token}` → incident → QA**.

## Preconditions

1. Instance A (và B nếu federation) ERP lên; login staff có `trace:read`, `catalog:batch:read`, `inventory:stock:read`.
2. Có lô `available`, tồn > 0; đã confirm ít nhất một receipt/issue để projector tạo `trace_event` / `trace_link`.
3. Worker outbox/trace chạy (lag chấp nhận được trên `/api/v1/trace/status`). Banner “Cần kiểm tra worker trace” khi pending &gt; 300s — xem failure-runbook.
4. (Tuỳ chọn) AI profile Compose; khi tắt, chat vẫn trả template + `aiUnavailable`.
5. (P14) Đơn POS/sales `fulfilled` có ≥1 `sales_order_line_lot` để có QR invoice.

## Ma trận docs ↔ code ↔ test

| Capability | Code / plan | Suite / phase | Verdict |
| --- | --- | --- | --- |
| Provenance / projector | `contexts/traceability`, worker | `test:platform:trace` | OK |
| Backward / forward | `backward.ts`, `forward.ts` | unit + platform | OK |
| Passport / QR lô | `qr-token`, `/passport/{token}` | P08 | OK local |
| Hub deep-links SP/chứng từ/đơn | P14-T01…T04 | phase-14 + hub UI | **OK** local (`/trace?batchId=&documentId=&direction=`) |
| Invoice public `/trace/{token}` + incident | P14-T05…T10 | phase-14 / BRD-Trace | **OK** MVP (`test:sales:public-trace`; QA inbox `trace:incident:*`) |
| AI getTrace / chat / security | `contexts/ai`, `test:ai:security` | 60 cases | OK baseline |
| `QualityIssue` ops | P12 | unit lifecycle | OK — **≠** customer `lot_incident` |

```mermaid
flowchart LR
  Trading[M03_confirm] --> Outbox --> Projector[trace_projector]
  Projector --> Graph[trace_event_link]
  Graph --> Hub[ERP_trace_hub]
  Sales[POS_fulfill] --> Token[OrderTraceToken]
  Token --> Portal["/trace/token"]
  Portal --> Incident[lot_incident]
  Incident --> QA[ERP_inbox]
  Hub --> GetTrace[AI_getTrace]
```

## Steps thao tác + Expected

### A — Trace + AI (đã ship)

| # | Bước | Expected |
| --- | --- | --- |
| 1 | Confirm trading (receipt/issue) có lô | Outbox event; business OK dù projector lag |
| 2 | `/trace` status | Lag hữu hạn; lagging → kiểm worker |
| 3 | Backward / forward theo batchId | Nodes/edges/gaps; không private buyer/cost |
| 4 | Passport QR → `/passport/{token}` | Allowlist; revoke → 404 |
| 5 | `/assistant` hỏi lô | Số/unit/source; gap → verification missing / risk unknown |
| 6 | (P14) Deep-link `/trace?batchId=` từ chứng từ/đơn/AI | Prefill hub + lot picker |

### B — Invoice QR khách lẻ (P14 — đã ship MVP)

| # | Bước | Expected |
| --- | --- | --- |
| 7 | Fulfill đơn POS lot-managed | Mint `OrderTraceToken`; QR = `{PUBLIC_BASE_URL}/trace/{raw}` |
| 8 | Quét QR trên mobile | Portal: dòng **tách theo lô**; không giá/tồn; client-fetch public API |
| 9 | Báo cáo vấn đề (qty hợp lệ ± evidence) | Mã `INC-…`; status submitted; ≤5 file JPEG/PNG/WebP/MP4 |
| 10 | QA inbox (`demo-approver-a` / manager) + N≥3 | Hint ngưỡng; quarantine/recall + portal banner đỏ |

## Automated commands

```bash
npm run test:traceability:unit
npm run test:sales:public-trace
npm run test:ai:tools
npm run test:ai:golden
npm run test:ai:security
# Docker + Postgres (Linux/CI node_modules):
npm run test:platform:trace
npm run test:platform:ai-tools
DEMO_ONLY=true node deploy/scripts/journey-p09-trace.mjs
```

## Vấn đề bắt buộc đối chiếu

1. Verification precedence (gap → missing).  
2. Chat backward-only vs tool forward.  
3. Redaction public (passport **và** invoice portal).  
4. `QualityIssue` ≠ `lot_incident`.  
5. Passport `/passport/*` ≠ invoice `/trace/{token}`.  
6. Worker lag banner = outbox traceability, không phải UI hỏng.  
7. G09/G10/G14 formal — suite xanh ≠ gate đóng.

### Kết quả automated / smoke (sau P14 MVP)

| Kiểm tra | Kết quả |
| --- | --- |
| `test:ai:security` | pass — 60 |
| `test:traceability:unit` | pass |
| `test:sales:public-trace` | pass — privacy, qty/cap, evidence MIME |
| Platform Docker trên host win32+WSL esbuild | N/A (cần Linux `npm ci`) |
| Invoice portal / hub / inbox | **OK** MVP trên instance A (Docker ERP); G14 formal còn mở |

## Out of scope (vẫn)

- Auto refund / payment.  
- AiPanel trên trang lô (R8).  
- Issue draft UI (T04b), `REPEATED_RETRY` (T05b).  
- Shared-DB multi-tenant.
