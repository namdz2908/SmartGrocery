# Kết quả kiểm tra backend Catalog

Cập nhật tài liệu ngày 06/12/2026. Tài liệu phân biệt kết quả đã kiểm tra với các việc còn mở; không xác nhận toàn bộ tính năng đã nghiệm thu.

## Đã chạy đạt

| Kiểm tra                                                  | Kết quả                                                                                                                                                         |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci --no-audit --no-fund`                             | Đạt trong lượt triển khai ban đầu                                                                                                                               |
| `npm run db:generate`                                     | Generate Prisma Client 7.10.1 đạt trong lượt triển khai ban đầu (DATABASE_URL mẫu, không kết nối DB)                                                            |
| `npm run build`                                           | Đạt trong lượt rà soát gần nhất                                                                                                                                 |
| `npm run test:catalog`                                    | 22 test nghiệp vụ đạt trong lượt rà soát gần nhất                                                                                                               |
| `npm run test:catalog:http`                               | 7 test HTTP đạt trong lượt rà soát gần nhất; môi trường sandbox cần cho phép kết nối localhost                                                                  |
| `npm run test:catalog:openapi`                            | 15 path, schema request và Bearer security đạt trong lượt rà soát gần nhất                                                                                      |
| ESLint các module Catalog/Category/Unit/Food và test HTTP | Không có lỗi trong lượt triển khai ban đầu                                                                                                                      |
| Nạp Prisma Client bằng ts-node                            | Đạt với experimentalResolver trong lượt triển khai ban đầu                                                                                                      |
| Kết nối PostgreSQL từ cấu hình được cung cấp              | Thành công; chỉ dùng truy vấn đọc, không ghi dữ liệu                                                                                                            |
| Sự tồn tại của bảng                                       | Đã thấy `users`, `categories`, `units`, `foods`, `food_images`, `group_members`, `_prisma_migrations`; chưa đối chiếu toàn bộ cột/index hoặc nội dung migration |

Test HTTP dùng controller, DTO, guard và service thật với Prisma mock. Test Storage dùng SDK mock. Các kiểm thử này không thay thế kiểm thử PostgreSQL/Supabase thật. Chưa chạy toàn bộ test template của các module ngoài Catalog.

## Cần nghiệm thu với dịch vụ thật

Workspace đã có `backend/.env` với `PORT` và `DATABASE_URL`. Kết nối database đã được kiểm tra thành công. File vẫn thiếu cấu hình JWT/email bắt buộc cho AuthModule/MailModule và cấu hình Storage cho thao tác ảnh. Database đang dùng dịch vụ PostgreSQL/Supabase nên không cần Docker local để kết nối dịch vụ này.

Chưa chạy migration, seed, CRUD API hoặc upload ảnh trên database/bucket thật trong các lượt kiểm tra này. Không thay đổi dữ liệu của nhóm. Việc kết nối thành công không xác nhận các luồng ghi dữ liệu đã hoạt động đúng.

1. Giữ `.env` đã có và bổ sung biến thiếu theo `.env.example`; xác nhận database development trước khi ghi dữ liệu. Không ghi đè file bằng bản mẫu.
2. Kiểm tra trạng thái migration của nhóm; chỉ chạy `npm run db:migrate` nếu cần áp dụng migration. Sửa trường hợp seed trùng tên/khác ký hiệu trước, sau đó chạy `npm run db:seed` hai lần để kiểm tra không tạo trùng.
3. Nam hoàn thiện đăng nhập để cấp access token đúng hợp đồng `sub`/`exp`/HS256 trong `CATALOG.md`.
4. Dùng Postman thử Admin, LEADER, MEMBER và người ngoài nhóm; thử FK conflict khi xóa dữ liệu đang được dùng.
5. Tạo private bucket, cấu hình Storage; kiểm tra upload, signed URL, chọn ảnh chính và xóa ảnh.

## Vấn đề đã biết và việc cần phối hợp

Danh sách chi tiết và kết quả cần đạt nằm ở [CATALOG.md, mục 10](CATALOG.md#10-các-việc-còn-lại-trước-khi-nghiệm-thu):

- Auth hiện chưa cấp token khi đăng nhập; cần phối hợp Nam, không thuộc phần triển khai đăng nhập của Catalog.
- Hợp đồng response/mã lỗi giữa API REST và API theo tài liệu môn học chưa được thống nhất đầy đủ với frontend.
- Seed có thể thất bại khi đơn vị đã tồn tại trùng tên nhưng dùng ký hiệu khác dữ liệu mẫu.
- PUT Food kèm ảnh có thể đã cập nhật trường dữ liệu trước khi upload thất bại.
- Kiểm tra ảnh và xóa Food chưa được đồng bộ với upload đồng thời; cần tránh để object Storage mất liên kết metadata.
- Quy tắc chỉ LEADER được ghi dữ liệu nhóm còn cần xác nhận với nhóm.

Các vấn đề này chưa được sửa bằng việc cập nhật tài liệu và chưa được bộ test hiện tại kiểm chứng đầy đủ.

## Các thay đổi nền tảng cần biết

- AuthModule được bổ sung import DatabaseModule để resolve PrismaService.
- Import `src/...` trong Auth được đổi thành đường dẫn tương đối để Node chạy được bản production.
- `start:prod` dùng `dist/src/main`, đúng cấu trúc build hiện tại có Prisma Client ngoài `src`.
- ValidationPipe bật transform cho DTO query/body; CORS dùng danh sách origin từ môi trường.
- Swagger dùng bản tương thích NestJS 11; lockfile đã được đồng bộ.
- Catalog có cấu hình Jest riêng để xử lý các dependency ESM hiện có, không đổi cấu hình test toàn dự án ngoài bổ sung alias `src/`.

## Lưu ý khi bàn giao Git

Giữ `.env` ngoài Git; `.env.example` chỉ chứa giá trị mẫu. Không ghi connection string, mật khẩu hoặc service-role key vào tài liệu/Postman. Đưa code lên nhánh riêng để review và ghi rõ các việc chưa nghiệm thu trong Merge Request; không xem test giả lập đạt là xác nhận sẵn sàng production.
