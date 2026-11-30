# Kịch bản Trace + Lô + AI (đối chiếu & kiểm thử)

Topology & login: [`two-enterprise-ab.md`](./two-enterprise-ab.md).  
Hàng hoá A↔B: [`ab-goods-flows.md`](./ab-goods-flows.md).  
SoT: `documents/phase-plan/phase-08-traceability.md`, `phase-10-ai.md`, `ui-ai-spec-v1.md`.

## Mục tiêu

Đối chiếu chuỗi **Trading confirm → trace projector → backward/forward → passport/QR → AI lot lookup/risk** trên code đã ship. Không bao gồm BRD invoice portal `/trace/{token}` (product gap).

## Preconditions

1. Instance A (và B nếu federation) ERP lên; login staff có `trace:read`, `catalog:batch:read`, `inventory:stock:read`.
2. Có lô `available`, tồn > 0; đã confirm ít nhất một receipt/issue để projector tạo `trace_event` / `trace_link`.
3. Worker `trace-projector` chạy (lag chấp nhận được trên `/api/v1/trace/status`).
4. (Tuỳ chọn) AI profile Compose; khi tắt, chat vẫn trả template + `aiUnavailable`.

## Ma trận docs ↔ code ↔ test

| Capability | Code chính | Suite | Verdict |
| --- | --- | --- | --- |
| Provenance / projector | `contexts/traceability`, `workers/trace-projector.ts` | `npm run test:platform:trace` | OK |
| Backward / forward | `backward.ts`, `forward.ts` | unit + platform | OK |
| Passport / QR / evidence | `passport-*`, `qr-token.ts` | unit + platform + gateway | OK local |
| Federation summary | `publish-trace-summary.ts` | `npm run test:platform:federation` | OK code; G09 formal mở |
| Quality issues lifecycle | `quality-issues.ts` | `npm run test:traceability:unit` | Covered unit |
| AI getTrace bounds / status | `execute-tool.ts` | `npm run test:ai:tools` | Covered |
| AI chat gap → missing | `chat-lot-lookup.ts` | `npm run test:ai:golden` | Covered |
| AI security bundle | tools/golden/draft/risk/t06 | `npm run test:ai:security` | Baseline mở rộng (tools+golden chat+draft+risk+t06); đếm thực tế sau khi chạy |
| Invoice public `/trace/{token}` | sales mint only | — | **Product gap** — out of scope |

```mermaid
flowchart LR
  Trading[M03_confirm] --> Outbox --> Projector[trace_projector]
  Projector --> Graph[trace_event_link]
  Graph --> BW[backwardTrace]
  Graph --> FW[forwardTrace]
  BW --> GetTrace[AI_getTrace]
  GetTrace --> Chat[chat_lot_lookup]
  Chat --> Risk[risk_v1]
  Graph --> Quality[quality_issues]
```

## Steps thao tác + Expected

| # | Bước | Expected |
| --- | --- | --- |
| 1 | Confirm trading (receipt/issue) có lô | Outbox event; business local OK dù projector lag |
| 2 | `GET /api/v1/trace/status` hoặc UI `/trace` status | Lag hữu hạn; không báo lịch sử đầy đủ khi lag cao |
| 3 | `GET /api/v1/lots/{batchId}/trace/backward?depth=3` | Nodes/edges/gaps; `verificationState`; không private buyer/cost |
| 4 | `GET .../trace/forward` | Downstream impact; dedupe issuer-qualified |
| 5 | Approve passport + issue QR → `/passport/{token}` | Public allowlist only; revoke → không lộ metadata |
| 6 | `/assistant` hỏi lô theo UUID hoặc `(issuer, lotCode)` | Answer có số/unit/asOf/sourceIds; ambiguous nếu trùng mã 2 issuer |
| 7 | Khi trace có gap `pending`/`missing` | AI `verificationStatus=missing` (ưu tiên hơn partner); risk-v1 đưa `TRACE_GAP_OR_PARTNER` vào **unknowns** (không alert) khi verification=`missing`; alert khi còn `partner_asserted` không missing |
| 8 | Tắt AI provider | Template answer; `aiUnavailable`; link fallback `/trace` |

## Automated commands

```bash
npm run test:traceability:unit
npm run test:ai:tools
npm run test:ai:golden
npm run test:ai:security
# Docker + Postgres:
npm run test:platform:trace
npm run test:platform:ai-tools
# Live A/B/C (demo):
DEMO_ONLY=true node deploy/scripts/journey-p09-trace.mjs
```

## Vấn đề bắt buộc đối chiếu

Ghi pass / fail / N/A khi chạy:

1. **Verification precedence:** có gap ⇒ AI `verificationStatus=missing`, không chỉ còn `partner_asserted`. Risk: `missing` → unknown; `partner_asserted` + gap text → alert.
2. **Chat vs tool asymmetry:** chat chỉ `getTrace` backward depth=3; tool vẫn hỗ trợ forward — documented, không đổi product trong phase này.
3. **Redaction:** output/audit không chứa `privatePayload`, Bearer, cost/margin ngoài allowlist.
4. **Immutability:** ack/resolve quality issue không xóa `trace_event` / `trace_link`.
5. **Policy:** thiếu `trace:read` ⇒ getTrace deny; không escalate service token.
6. **BRD lệch product:** sales mint `/trace/{token}` vs lot passport `/passport/{token}` — product gap, không fail suite Trace/AI đã ship.
7. **Gate mở:** G09/G10 unsigned — suite xanh ≠ gate đóng.
8. **Docker:** platform suites N/A nếu host không chạy được Docker — ghi lý do, không claim pass.
9. **Đếm `test:ai:security`:** thực tế sau mở rộng = **60** cases (tools 10 + golden/chat 15 + draft 9 + risk 18 + t06 8); ui-ai-spec vẫn ghi 48 lịch sử.
10. **Regression trading:** không đổi module trading trong phase coverage này.

### Kết quả automated (host chạy plan)

| Kiểm tra | Kết quả |
| --- | --- |
| Verification precedence (TC-A1, TC-B1) | pass |
| Chat backward-only asymmetry (TC-A4 + chat assert depth=3) | pass / documented |
| Redaction privatePayload (TC-A*) | pass |
| Quality ack/resolve immutability of trace tables | pass (lifecycle chỉ đụng quality_issue + audit) |
| `test:ai:security` | pass — 60 |
| `test:traceability:unit` | pass — 18 |
| `test:platform:trace` / `test:platform:ai-tools` | **N/A** trên host này — `run-platform-test` qua bash/WSL nhưng `node_modules` là win32 (`esbuild` thiếu `@esbuild/linux-x64`). Cần `npm ci` trong môi trường Linux/WSL thuần hoặc CI. |
| BRD invoice `/trace/{token}` | N/A product gap |
| G09/G10 formal sign-off | N/A still open |

## Out of scope

- BRD invoice portal + customer incident form (`documents/requirements/BRD-Trace.md`).
- AiPanel trên trang lô/document (R8 / T03b).
- Issue draft UI (T04b), rule `REPEATED_RETRY` (T05b).
- Ký chính thức G09/G10.
