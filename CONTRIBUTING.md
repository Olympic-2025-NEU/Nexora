# Đóng góp cho Nexora

Cảm ơn bạn đã giúp cải thiện Nexora, nền tảng truy xuất hàng hóa liên doanh nghiệp mã nguồn mở. Mỗi doanh nghiệp tự giữ cơ sở dữ liệu riêng; thay đổi về lô, tồn kho và sự kiện liên doanh nghiệp cần bảo toàn nguồn gốc dữ liệu.

## Bắt đầu

1. Đọc [README](README.md), [kiến trúc](ARCHITECTURE.md) và [giới hạn tin cậy](documents/guides/TRUST-AND-LIMITS.md).
2. Dùng Node.js 22+ và Docker Compose v2; chạy `npm ci` và `npm run db:generate`.
3. Tạo nhánh từ `develop` (`feature/*`, `fix/*`, `docs/*`) và mở pull request vào `develop`. Nhánh `main` là bản ổn định để phát hành.
4. Mô tả vấn đề, cách sửa và cách kiểm tra trong pull request. Với thay đổi dữ liệu, nêu rõ migration và cách nâng cấp dữ liệu cũ.

## Quy ước thay đổi

- Giữ ranh giới `contexts/` và `platform/` theo [hướng dẫn tầng mã](documents/referents/MVC_DDD_LAYERING.md); nghiệp vụ ghi dữ liệu phải đi qua application service/repository.
- Không gộp tồn của các lô khác nguồn hoặc lần nhập khác nhau. Giữ idempotency và audit khi thay đổi chứng từ, tồn hoặc federation.
- Thêm `SPDX-License-Identifier: AGPL-3.0-only` vào tệp mã mới (dùng cú pháp comment phù hợp); giữ thông báo giấy phép của thư viện bên thứ ba. Không sửa migration đã áp dụng chỉ để thêm comment vì checksum Prisma.
- Không commit `.env`, mật khẩu, token, ảnh chứa thông tin riêng hoặc dữ liệu doanh nghiệp thật. Dùng fixture tổng hợp.
- Cập nhật OpenAPI, tài liệu và kiểm thử liên quan khi thay đổi API hoặc hành vi.

## Kiểm tra trước pull request

Chạy các lệnh phù hợp với phần bạn thay đổi: `npm run lint`, `npm run typecheck`, `npm run test`, `npm run check:spdx`, `npm run check:licenses`, `npm run check:secrets`. CI trên pull request chạy các kiểm tra và build bổ sung. Xem [quy trình triển khai](deploy/README.md) để thử trên instance riêng.

## Báo lỗi và đề xuất

Dùng [GitHub Issues](https://github.com/Olympic-NEU/Nexora/issues) với bước tái hiện, kết quả mong đợi/thực tế và phiên bản hoặc commit. Che thông tin nhạy cảm trước khi gửi. Với lỗ hổng bảo mật, làm theo [SECURITY.md](SECURITY.md) và không đăng chi tiết khai thác lên issue công khai.

Mọi đóng góp mã nguồn vào dự án được phát hành theo [AGPL-3.0-only](LICENSE); hãy bảo đảm bạn có quyền đóng góp mã đó.
