# Giá trị & thị trường ngách

**Nhãn:** định vị sản phẩm / nội dung go-to-market (tài liệu) — không phải bằng chứng doanh thu.

## Ngách: chuỗi cung ứng nông sản xuất khẩu

Hợp tác xã / đầu chuỗi → nhà phân phối / xuất khẩu → bán lẻ / nhập khẩu. Truy xuất là bắt buộc hoặc có giá trị cao khi nhà nhập khẩu / kiểm định yêu cầu hồ sơ lô.

### Bài toán “con gà – quả trứng”

Đầu chuỗi vẫn nhận giá trị **cục bộ** dù đối tác chưa dùng Nexora: quản lý lô–kho–chứng từ, xuất hồ sơ nguồn gốc cho nhà nhập khẩu, QR/Passport theo policy công bố. Khi đối tác tham gia, cùng mô hình Private DB + sự kiện liên doanh — không bắt giao database cho bên thứ ba.

## Ai trả công — Ai hưởng lợi

| Vai trò | Trả công / vận hành | Hưởng lợi chính |
| --- | --- | --- |
| Đầu chuỗi (HTX / nông hộ liên kết) | Self-host hoặc thuê vận hành instance | Kiểm soát dữ liệu lô; hồ sơ xuất khẩu; giảm phụ thuộc nền tảng tập trung |
| Phân phối / xuất khẩu | Instance riêng + liên kết partner | Receiving Confirmation; nối chuỗi không share DB |
| Bán lẻ / nhập khẩu | Instance riêng | Bán theo lô; QR; trả lời sự cố nhanh trong phạm vi policy |
| Người tiêu dùng | Không trả Nexora trực tiếp | Tra cứu thông tin **được phép công bố** qua Passport |
| Nhà cung cấp phần mềm / SI | Triển khai, bảo trì OSS | Dịch vụ triển khai trên nền AGPL |

## So sánh ngắn

| Tiêu chí | ERP đơn doanh nghiệp | Tem QR / nền tảng truy xuất tập trung | **Nexora** |
| --- | --- | --- | --- |
| Ai giữ dữ liệu | Doanh nghiệp (thường 1 org) | Bên thứ ba / nền tảng | **Từng DN giữ DB riêng** |
| Liên thông chuỗi | Thường không / EDI nặng | Có, nhưng tập trung | **Sự kiện có xác thực giữa instance** |
| Mã nguồn mở | Tùy sản phẩm | Thường đóng | **AGPL-3.0-only** |
| Tự triển khai SME | Có thể nặng | Ít (SaaS) | **Compose self-hosted** |
| Truy xuất gắn nghiệp vụ | Tách module hoặc thiếu | Tem tách ERP | **Confirm chứng từ → sự kiện** |

Nexora **không** định vị là ERP đầy đủ (tài chính, CRM, POS rộng, sản xuất). Module M02/M03 là nguồn sinh dữ liệu truy xuất.

## Pháp lý

Không trích số hiệu văn bản pháp luật trong tài liệu công khai cho đến khi nhóm xác minh từ nguồn chính thống (xem câu hỏi mở trong `documents/plans/REPOSITIONING-PLAN.md` §10-Q5).
