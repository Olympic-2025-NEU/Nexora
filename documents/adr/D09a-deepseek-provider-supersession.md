# D09a — Provider AI: DeepSeek chính, Ollama dự phòng

- Ngày: 2026-11-30. Trạng thái: **quy tắc provider local-only của D09 bị thay thế** bởi quyết định Gate G10 (2026-11-28).
- Quyết định: `services/ai` dùng DeepSeek cloud làm provider chính; Ollama local là fallback tự động. Mọi lỗi DeepSeek (402/401/403, 429/5xx, timeout, mất mạng, response rỗng/sai) đều chuyển sang local model. 402/401/403 khóa DeepSeek đến khi restart process. Provider phục vụ được log theo tên; không log question, facts, answer hoặc key.
- Guardrails giữ nguyên: secret chỉ nằm trong instance env file, không bao giờ nằm trong repo; chỉ gửi structured facts đã sanitize; internal token bảo vệ endpoint; input policy, timeout và output cap giữ nguyên.
- Nguồn: `documents/adr/0009-ai-provider.md`, `documents/adr/D09-ai-provider-boundary.md`; Gate G10 và LLM Council 2026-11-30.
