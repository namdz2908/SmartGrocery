# Kiểm thử API/DB thật cho các module Frontend của Tính

Đối chiếu `frontend-guidelines.md` và `frontend-implementation-plan.md` ở thư mục
ngoài repository. Kiểm thử qua **repository Flutter → Dio dùng chung → NestJS
thật → PostgreSQL 18 thật**, có migrations, constraints và triggers. Không mock
HTTP, Prisma, service hoặc guard. Token được giữ trong bộ nhớ của test thay cho
plugin secure storage trên thiết bị.

## Kết quả

- **18/18 kịch bản tích hợp** vượt qua.
- **296/296 test Frontend** mặc định vượt qua; `dart analyze` không có lỗi.
- **99/99 test Backend**, thuộc 22 suite, vượt qua.
- Backend build, Prisma generate và cả hai migration chạy thành công.
- Đối chiếu toàn bộ hàng của **12 bảng nghiệp vụ** trước/sau hai API preview:
  không có thay đổi. DB không có tồn kho âm hoặc lô hàng lọt sang nhóm khác.

| Phần | Luồng đã chạy trên API/DB thật |
| --- | --- |
| Catalog | Đọc đơn vị, danh mục, thực phẩm; tìm kiếm, phân trang, scope nhóm; từ chối Member ghi danh mục chung và đọc thực phẩm riêng nhóm khác. |
| Tủ lạnh | Thêm đơn/bulk; giữ đúng decimal và ngày; cập nhật/xóa giá trị nullable; tiêu thụ, bỏ, FEFO; bỏ qua lô hết hạn; lịch sử, thống kê, tổng hợp; chặn vượt tồn kho và truy cập khác nhóm; quyền người tạo/Leader; hai yêu cầu không thể tiêu thụ cùng lượng hàng hai lần. |
| Mua sắm | Tạo/sửa/xóa danh sách và sản phẩm; Leader giao/hủy người mua; Member bị từ chối giao việc; tạo notification thật; đánh dấu mua và reset; tiền/số lượng; chặn hoàn thành khi còn PENDING; hoàn thành/lưu trữ; chặn sửa trạng thái cuối; cập nhật liên tiếp và đồng thời. |
| Công thức | GROUP CRUD dùng chung trong gia đình; patch metadata giữ nguyên nguyên liệu; xóa nullable; COMMON chỉ Admin được sửa; đọc COMMON bằng Member; chặn khác nhóm và xóa công thức đã dùng trong kế hoạch. |
| Kế hoạch bữa ăn | Món trực tiếp và công thức; slot trùng; lọc khoảng ngày; patch giữ items; hoàn thành có quy đổi khẩu phần và trừ tồn chính xác một lần; thiếu nguyên liệu rollback toàn bộ; hủy giữ nguyên tồn kho. |
| Hai phần Gợi ý | Parse response thật; tính theo khẩu phần và thiếu hụt; đúng đơn vị; không tự tạo danh sách; bỏ kế hoạch đã hủy; không ghi vào 12 bảng nghiệp vụ. |
| Thông báo | GET lịch sử theo đúng người nhận; phân trang, lọc loại/trạng thái; SENT/FAILED/PENDING; groupId/sentAt nullable; tài khoản chưa có nhóm vẫn đọc được lịch sử riêng. Read receipt mới (`readAt`, unread count, PATCH read) chưa nằm trong lần nghiệm thu API/DB này; cần áp dụng migration trước khi kiểm tra tích hợp. |
| Phiên đăng nhập | Đăng ký → email xác minh nội bộ → verify → login thật; JWT hết hạn thật (TTL 5 giây); nhiều request đồng thời dùng chung một lần refresh, có refresh-token rotation lưu trong DB. |

## Lỗi đã sửa

1. **Mua sắm báo 409 khi sửa sản phẩm lần tiếp theo dù không có người sửa cùng.**
   Trigger PostgreSQL ghi `updated_at` tới microsecond; `Date` trong JavaScript
   chỉ giữ millisecond. So sánh bằng timestamp đọc trở lại gây xung đột giả.
   Đưa việc đọc và cập nhật item vào cùng transaction `Serializable`, giữ
   kiểm tra nhóm/trạng thái/duplicate; PostgreSQL phát hiện cạnh tranh thực.
   Bộ test thật tái hiện lỗi trước khi sửa và chạy được sau khi sửa.
2. **Đăng ký trả 500 ở bản build Backend.** Email template được chép vào
   `dist/mail`, trong khi code chạy ở `dist/src/mail`. Sửa `nest-cli.json` để
   asset nằm trong `dist/src`; xác nhận bằng đăng ký và nhận email thật nội bộ.
3. **Môi trường Backend chưa đồng bộ.** `npm ci` thất bại vì lockfile thiếu
   dependency; thư viện cài thiếu schedule/cron/Firebase và Prisma client cũ.
   Sửa lockfile, cài lại dependency và thêm generate vào runner trước build.
   `npm ci --dry-run --ignore-scripts --no-audit --no-fund` đã chạy thành công.
4. **`npm test` không chạy được suite Catalog do thư viện Nest ESM.** Đồng bộ
   cấu hình transform Jest mặc định với cấu hình Catalog hiện có; toàn bộ 22
   suite chạy được, không thay guard hay cách xác thực của ứng dụng.

## Chạy lại trên Windows

Cần Node, dependencies Backend/Frontend đã cài, PostgreSQL 18, Git OpenSSL và
Flutter SDK. Từ `backend/`:

```powershell
npm.cmd ci
node tool/run-live-modules.cjs
```

Nếu SDK nằm nơi khác, đặt biến môi trường trước khi chạy:

```powershell
$env:PG_BIN = 'C:\Program Files\PostgreSQL\18\bin'
$env:OPENSSL_EXE = 'C:\Program Files\Git\usr\bin\openssl.exe'
$env:FLUTTER_ROOT = 'C:\Users\LENOVO\flutter'
node tool/run-live-modules.cjs
```

Runner tự khởi tạo cluster/DB riêng, chọn các cổng localhost trống, chạy
migrations/generate/build, cấp fixture, gọi bộ test ở
`frontend/tool/live_api/live_modules_test.dart`, đối chiếu DB rồi tắt dịch vụ.
Không cần khởi động PostgreSQL service hay Backend bằng tay. Thư mục dữ liệu
và log nằm trong `backend/.tmp/live-api/live_<timestamp>/`, đã được Git ignore;
`result.json` ghi kết quả DB, `flutter-live.log` ghi tên từng kịch bản. Đường
dẫn ASCII trong thư mục Temp là junction cho công cụ PostgreSQL trên Windows.
Không chạy hai runner đồng thời vì chúng dùng chung thư mục build Backend.

Mật khẩu/JWT được sinh riêng từng lượt; config chứa token bị xóa trong cleanup.
SMTP là bộ nhận TLS nội bộ, không chuyển tiếp email ra ngoài; TLS vẫn xác minh
certificate. Các tài khoản được đăng ký/xác minh/đăng nhập đúng API; cờ Admin
chỉ được cấp cho tài khoản fixture trong DB riêng đó.

## Giới hạn của lần kiểm thử

- Dùng PostgreSQL cục bộ cùng schema/migrations của dự án; **chưa kiểm thử
  Supabase từ `.env`**, kết nối triển khai, RLS hoặc dữ liệu đang dùng chung.
- Firebase và cron tắt; đã kiểm tra lịch sử DB/API cùng notification do giao
  việc, chưa kiểm tra push tới thiết bị, FCM token hoặc tác vụ nhắc hạn thực tế.
- Đây là kiểm thử repository/API/DB native. Luồng điều hướng AppShell trên thiết
  bị, Chrome kết nối API thật, CORS triển khai và upload Storage chưa nằm trong
  kết quả này. Auth/Groups chỉ được dùng để chuẩn bị tài khoản/nhóm kiểm thử.
- Không thay đổi hợp đồng API, không commit/push trong đợt kiểm thử này.
