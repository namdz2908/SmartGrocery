# Bàn giao backend — Lê Kim Tính

## 1. Phạm vi

Nguồn phân công: sheet **Xây dựng Backend**, dòng 6 của workbook phân công nhóm 3.

| Đầu việc                                      | Thành phần triển khai                                     |
| --------------------------------------------- | --------------------------------------------------------- |
| CRUD danh mục                                 | `src/category/`                                           |
| CRUD đơn vị đo                                | `src/unit/`                                               |
| CRUD thực phẩm                                | `src/food/food.service.ts`, `food.controller.ts`          |
| API Admin theo tài liệu môn học               | `src/catalog/legacy-catalog.controller.ts`                |
| Validation, quyền, lỗi dùng chung             | `src/catalog/`                                            |
| Dữ liệu nền                                   | `prisma/seed.ts`                                          |
| Ảnh thực phẩm (phần tùy chọn trong phân công) | `src/food/food-image.*`                                   |
| Test nghiệp vụ và HTTP                        | `src/catalog/catalog.spec.ts`, `test/catalog.e2e-spec.ts` |

Auth/đăng nhập, quản lý nhóm, tủ lạnh, mua sắm, công thức và kế hoạch bữa ăn do các thành viên khác phụ trách. Catalog không cấp token. Quản lý tài khoản và quyền Admin hệ thống thuộc `src/admin/`; xem [tài liệu phân quyền](AUTHORIZATION.md).

Trạng thái cập nhật 06/12/2026: các tính năng trên đã có code và test, đang chuẩn bị review/tích hợp. Build, 22 test nghiệp vụ, 7 test HTTP và kiểm tra Swagger 15 đường dẫn đã đạt trong lượt rà soát gần nhất. Đã kiểm tra kết nối PostgreSQL và sự tồn tại của các bảng bằng truy vấn chỉ đọc; chưa nghiệm thu CRUD, seed và Storage trên dịch vụ thật. Các vấn đề còn mở được liệt kê ở mục 10 và [VERIFICATION.md](VERIFICATION.md).

## 2. Cách tổ chức

Controller nhận và validate request → Service kiểm tra quyền/nghiệp vụ → Prisma truy vấn PostgreSQL. `CatalogModule` tập hợp ba tính năng và xuất các service để module khác sử dụng. `CatalogAccessService` là nơi duy nhất quyết định quyền. DTO không nhận người tạo, quyền Admin hay thay đổi nhóm sở hữu.

Migration `20261225180000_custom_units_per_record` cho phép đơn vị mặc định của Food là đơn vị danh mục hoặc nhãn nhập riêng trên Food; các tham chiếu đơn vị trong nghiệp vụ cũng lưu lựa chọn nhập riêng trên từng bản ghi. Lỗi duplicate/FK do database trả về được ánh xạ thành HTTP 409; không chỉ kiểm tra trùng bằng một truy vấn trước khi ghi.

## 3. Cài đặt và chạy

Yêu cầu Node 24, npm và PostgreSQL/Supabase. Chạy trong `smart-grocery/backend`:

```powershell
npm ci
if (-not (Test-Path -LiteralPath .env)) {
  Copy-Item -LiteralPath .env.example -Destination .env
}
# Giữ nguyên thông tin thật nếu .env đã tồn tại.
# Bổ sung DATABASE_URL, JWT và MAIL trước khi chạy toàn ứng dụng.
npm run db:generate
npm run build
npm run start:dev
```

Với database development cần khởi tạo schema, chạy `npm run db:migrate` trước khi khởi động ứng dụng. Lệnh này ghi vào database được cấu hình, vì vậy cần xác nhận đúng database và trạng thái migration của nhóm trước khi chạy. Không tự chạy lại migration chỉ vì đã nhận một file `.env`.

`npm run db:seed` thêm dữ liệu mẫu và không chủ động ghi đè bản ghi đã có; dùng transaction và advisory lock để tránh hai lần chạy đồng thời. Seed không chứa mật khẩu hoặc tạo Admin mặc định. Tuy nhiên, seed còn trường hợp lỗi khi đơn vị có sẵn trùng tên nhưng khác ký hiệu (mục 10); cần sửa và kiểm thử trước khi dùng seed để nghiệm thu trên database có dữ liệu.

Tại thời điểm rà soát, `.env` local đã tồn tại và có `PORT`, `DATABASE_URL`; kết nối PostgreSQL đã thành công. File vẫn thiếu các biến bên dưới, nên chưa đủ để chạy toàn ứng dụng:

| Nhóm cấu hình | Biến cần bổ sung                                                                | Khi cần                                 |
| ------------- | ------------------------------------------------------------------------------- | --------------------------------------- |
| JWT           | `JWT_ACCESS_TOKEN_SECRET`, `JWT_ACCESS_TOKEN_EXPIRATION` (số giây, ví dụ `900`) | Khởi động Auth và xác thực API          |
| Email         | `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS`, `MAIL_FROM`                 | MailModule hiện yêu cầu khi khởi động   |
| Storage       | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_FOOD_BUCKET`             | Thao tác ảnh với Supabase thật          |
| CORS          | `CORS_ORIGINS`                                                                  | Frontend trình duyệt gọi từ origin khác |

Phối hợp với Nam để thống nhất cấu hình Auth; không đưa khóa hoặc mật khẩu thật vào `.env.example`, tài liệu hay Postman. `.env` được Git ignore. Mỗi máy tự chuẩn bị cấu hình local.

- Base URL: `http://localhost:3000/it4788`.
- Swagger UI: `http://localhost:3000/it4788/docs`.
- OpenAPI JSON: `http://localhost:3000/it4788/docs-json`.
- CORS: danh sách origin tách bằng dấu phẩy trong `CORS_ORIGINS`.
- Cấu hình mail là yêu cầu từ AuthModule hiện tại dù chỉ dùng Catalog.

## 4. Hợp đồng xác thực và quyền

Gửi `Authorization: Bearer <accessToken>`. Nam cần phát hành JWT HS256 với `sub` là UUID người dùng và `exp` hợp lệ, ký bằng `JWT_ACCESS_TOKEN_SECRET`. Guard truy vấn database mỗi request: người dùng phải active, đã xác minh email. Quyền Admin lấy từ database, không tin claim do client cung cấp. Không cấu hình refresh-token secret giống access-token secret.

Auth đã triển khai cấp access/refresh token trong `login()`. Các Guard xác thực JWT và đọc trạng thái tài khoản/quyền hiện tại từ database; không tin claim quyền do client gửi. Kiểm thử Swagger/Postman cần token lấy từ luồng đăng nhập hợp lệ. Không bỏ Guard để nghiệm thu API.

| Đối tượng                                   | Đọc                    | Tạo/sửa/xóa     |
| ------------------------------------------- | ---------------------- | --------------- |
| Category/Food dùng chung (`groupId = null`) | Người dùng đã xác thực | System Admin    |
| Category/Food riêng của nhóm                | Thành viên nhóm        | LEADER của nhóm |
| Unit (dùng chung toàn hệ thống)             | Người dùng đã xác thực | System Admin    |
| `admin/*`                                   | System Admin           | System Admin    |

Đây là quy tắc triển khai được chọn vì sheet không ghi chi tiết quyền MEMBER. Nhóm có thể chỉnh tập trung tại `CatalogAccessService.group()`. System Admin không tự có quyền xem dữ liệu nhóm riêng khi chưa là thành viên.

`groupId` không truyền trong API REST: chỉ lấy dữ liệu chung. Có `groupId`: trả dữ liệu chung và của nhóm đó sau khi kiểm tra thành viên. Không cho chuyển nhóm một bản ghi qua PATCH. Category của Food phải là Category dùng chung hoặc của cùng nhóm. Unit phải tồn tại.

## 5. API REST theo ID

Tất cả endpoint có tiền tố `/it4788` và yêu cầu Bearer token. Body dùng JSON.

| Method               | Path              | Chức năng                 |
| -------------------- | ----------------- | ------------------------- |
| GET / POST           | `/categories`     | Danh sách / tạo danh mục  |
| GET / PATCH / DELETE | `/categories/:id` | Chi tiết / sửa / xóa      |
| GET / POST           | `/units`          | Danh sách / tạo đơn vị    |
| GET / PATCH / DELETE | `/units/:id`      | Chi tiết / sửa / xóa      |
| GET / POST           | `/foods`          | Danh sách / tạo thực phẩm |
| GET / PATCH / DELETE | `/foods/:id`      | Chi tiết / sửa / xóa      |

### Body

```json
{
  "name": "Rau củ",
  "description": "Rau dùng trong gia đình",
  "groupId": "<UUID nhóm, bỏ nếu dùng chung>"
}
```

```json
{ "name": "Kilôgam", "abbreviation": "kg" }
```

```json
{
  "name": "Cà rốt",
  "categoryId": "<UUID>",
  "defaultUnitId": "<UUID hoặc null>",
  "defaultCustomUnit": "<nhãn riêng hoặc null>",
  "groupId": "<UUID nhóm, bỏ nếu dùng chung>"
}
```

Food phải gửi đúng một trong `defaultUnitId` hoặc `defaultCustomUnit`. Đơn vị nhập riêng được lưu trên Food, không tạo Unit dùng chung. PATCH Food cho phép đổi qua lại bằng cách gửi cả hai field, đặt field không dùng thành `null`. PATCH Category: `name`, `description`. PATCH Unit: `name`, `abbreviation`. PATCH Food: `name`, `description`, `categoryId`, lựa chọn đơn vị, `isActive`. PATCH cần ít nhất một trường. Tên được trim, không nhận chuỗi trắng. UUID và giới hạn chiều dài được validate.

### Query danh sách

`page` mặc định 1; `limit` mặc định 20, tối đa 100; `search`; `sortBy=name|createdAt`; `sortOrder=asc|desc`. Category/Food có `groupId`; Food thêm `categoryId`, `isActive=true|false`. Giá trị boolean không hợp lệ bị từ chối. Sort có ID phụ để thứ tự ổn định.

```http
GET /it4788/foods?groupId=<UUID>&search=gà&isActive=true&page=1&limit=20
```

```json
{ "data": [], "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 } }
```

Chi tiết Food trả kèm Category, Unit và metadata ảnh. Dùng endpoint ảnh để lấy URL đã ký. Food có thể vô hiệu hóa bằng `isActive=false` để giữ lịch sử. Hard delete trả 409 nếu có tham chiếu từ tủ lạnh, mua sắm, công thức… Food đang có ảnh phải xóa ảnh trước. Không cascade xóa dữ liệu nghiệp vụ của thành viên khác.

## 6. API theo tài liệu môn học

| Method     | Path                           | Body                                                                     |
| ---------- | ------------------------------ | ------------------------------------------------------------------------ |
| GET / POST | `/admin/category`              | POST: `{name}`                                                           |
| PUT        | `/admin/category`              | `{oldName,newName}`                                                      |
| DELETE     | `/admin/category`              | `{name}`                                                                 |
| GET / POST | `/admin/unit`                  | POST: `{unitName}`                                                       |
| PUT        | `/admin/unit`                  | `{oldName,newName}`                                                      |
| DELETE     | `/admin/unit`                  | `{unitName}`                                                             |
| GET        | `/admin/logs`                  | Không body; đọc SystemLog hiện có, phân trang                            |
| GET        | `/food/unit`, `/food/category` | Không body                                                               |
| GET        | `/food`                        | Query danh sách như API REST                                             |
| POST       | `/food`                        | `{name,foodCategoryName,unitName,groupId?}`; multipart thêm `image`      |
| PUT        | `/food`                        | `{name,newName?,newCategory?,newUnit?,groupId?}`; multipart thêm `image` |
| DELETE     | `/food`                        | `{name,groupId?}`                                                        |

Hỗ trợ JSON và urlencoded; gửi file bắt buộc dùng multipart/form-data (urlencoded không truyền file được). API tên xử lý không phân biệt hoa thường. `groupId` là mở rộng vì schema cho phép nhiều nhóm: bỏ tham số chỉ hợp lệ khi người dùng thuộc đúng một nhóm. Category cùng tên ưu tiên bản của nhóm trước bản dùng chung. API Food theo tên sửa/xóa bản của nhóm, không sửa dữ liệu chung.

Các API Admin và CRUD Food theo tên trả `{code,message,data}`, giữ mã thành công tương ứng trong tài liệu (00110, 00116, 00122, 00128, 00129, 00135, 00141, 00146, 00160, 00178, 00184, 00188). `data` danh sách có phân trang. `food/unit`, `food/category` trả cấu trúc danh sách REST. Lỗi dùng HTTP chuẩn của Nest, chưa ánh xạ toàn bộ mã lỗi riêng trong tài liệu môn học. Frontend cần xử lý `statusCode`, `message`; đây là điểm nhóm cần thống nhất khi tích hợp.

API đơn vị cũ chỉ có `unitName`; khi tạo, abbreviation mặc định lấy tối đa 16 ký tự từ tên. Dùng API `/units` khi cần ký hiệu riêng. PUT đơn vị đổi tên không tự đổi ký hiệu.

## 7. Ảnh và Storage

Trong Supabase tạo bucket **private** `food-images`, cấu hình `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_FOOD_BUCKET`. Service-role key chỉ tồn tại phía server. Không có cấu hình thì CRUD thực phẩm vẫn hoạt động, thao tác Storage trả 503.

| Method | Path                                     | Chức năng                                 |
| ------ | ---------------------------------------- | ----------------------------------------- |
| POST   | `/foods/:foodId/images`                  | multipart, một file `image`, tối đa 5 MiB |
| GET    | `/foods/:foodId/images`                  | Metadata và URL có thời hạn 300 giây      |
| PATCH  | `/foods/:foodId/images/:imageId/primary` | Chọn ảnh đại diện                         |
| DELETE | `/foods/:foodId/images/:imageId`         | Xóa Storage và metadata                   |

Cho phép PNG/JPEG/WebP; đối chiếu MIME với chữ ký file. Đây là kiểm tra định dạng ban đầu, không phải bộ giải mã ảnh đầy đủ. Tên object do server sinh UUID, không dùng tên file người dùng. Ảnh mới không tự làm ảnh chính; chọn qua endpoint primary. Thao tác primary khóa hàng Food trong transaction để tránh hai ảnh chính khi có request đồng thời.

Upload thất bại khi ghi DB sẽ xóa bù object. Nếu xóa bù thất bại, server log đường dẫn orphan để vận hành dọn lại. Xóa ảnh thực hiện Storage trước rồi DB; nếu DB lỗi, gọi lại cùng endpoint để hoàn tất. Storage và PostgreSQL không có transaction chung.

PUT `/food` có cả field và ảnh thực hiện cập nhật field trước upload; nếu upload lỗi, field có thể đã đổi. Frontend nên dùng PATCH REST và endpoint ảnh riêng, tải lại dữ liệu khi nhận lỗi. POST `/food` có ảnh sẽ xóa bù Food vừa tạo nếu upload thất bại.

## 8. Kiểm thử và bàn giao

```powershell
npm run build
npm run test:catalog
npm run test:catalog:http
npm run test:catalog:openapi
```

Unit test kiểm tra scope, quyền, quan hệ, validation, JWT, lỗi ràng buộc và ảnh. HTTP integration chạy Nest thật với Prisma mock: kiểm tra routing, Bearer Guard, DTO, service và API môn học. Không giả định các test mock đã kiểm chứng network/Storage/transaction PostgreSQL thật.

Kiểm tra tích hợp sau khi bổ sung đủ cấu hình development và xử lý các vấn đề ở mục 10: kiểm tra migration, chạy seed hai lần; lấy JWT từ Auth; thử CRUD với Admin, LEADER, MEMBER; thử tên trùng; xóa Category/Unit/Food đang được tham chiếu; upload/list/primary/delete với bucket thật. Kết nối database thành công chỉ xác minh khả năng kết nối và sự tồn tại của bảng, chưa chứng minh các luồng ghi dữ liệu hoặc Storage hoạt động đúng.

Khi tích hợp với Nam: thống nhất JWT `sub`, secret và quy tắc quyền. Với Minh/Hoàng: sử dụng `foodId`, `categoryId` ổn định và lựa chọn đơn vị theo `unitId` hoặc `customUnit`; khi tạo tham chiếu cần tự kiểm tra Food active và cùng scope của module mình.

## 9. Chỉnh sửa sau này

- Thêm field request: DTO → Service → schema/migration nếu cần → test → tài liệu.
- Đổi quyền: `CatalogAccessService`; không rải kiểm tra role trong controller.
- Đổi Storage: `FoodImageService`.
- Đổi cách phân trang: DTO và ba hàm list tương ứng.
- API theo tên chỉ là adapter; nghiệp vụ ghi nằm ở service để tránh hai phiên bản logic.

Phần thiết kế Guard/slides ở sheet khác không nằm trong phạm vi bàn giao này. Guard trong code là thành phần cần thiết để bảo vệ chính API Catalog.

## 10. Các việc còn lại trước khi nghiệm thu

Các mục sau là vấn đề đã phát hiện khi rà soát, chưa được sửa trong lượt cập nhật tài liệu này:

| Ưu tiên | Công việc                                        | Kết quả cần đạt                                                                                                                   |
| ------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| 1       | Bổ sung env và tích hợp Auth với Nam             | Đủ cấu hình để khởi động; có token hợp lệ và tài khoản test, không chia sẻ secret trong Git                                       |
| 2       | Thống nhất response/mã lỗi với frontend          | Chốt `{code,message,data}` của API theo tài liệu và `{data,meta}` của REST; bổ sung mã lỗi còn thiếu nếu nhóm yêu cầu             |
| 2       | Sửa seed khi đơn vị trùng tên nhưng khác ký hiệu | Ví dụ có `Kilôgam`/`kilogram` thì không bỏ qua rồi tìm `kg` và thất bại; tái sử dụng ID đơn vị phù hợp, test chạy lặp lại         |
| 2       | Xử lý lỗi PUT `/food` kèm ảnh                    | Upload thất bại không khiến client hiểu nhầm rằng các trường Food chưa thay đổi; hoàn tác hoặc quy định kết quả từng phần rõ ràng |
| 2       | Đồng bộ upload ảnh và xóa Food                   | Không để ảnh được thêm giữa bước kiểm tra ảnh và xóa Food, gây mất metadata nhưng còn object trên Storage                         |
| 3       | Chốt quyền MEMBER/LEADER                         | Xác nhận với nhóm ai được ghi dữ liệu nhóm; hiện chỉ LEADER được ghi                                                              |
| 3       | Kiểm thử tích hợp thật                           | CRUD, quyền, ràng buộc, seed và ảnh được kiểm tra trên database/bucket development; ghi lại kết quả                               |

Code có thể được đưa lên nhánh riêng để review. Hoàn thành test giả lập chưa đủ để đánh dấu toàn bộ phần việc đã nghiệm thu hoặc sẵn sàng triển khai production.
