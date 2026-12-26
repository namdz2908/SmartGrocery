# Phân quyền hệ thống

## Mô hình hiện tại

- Mọi API nghiệp vụ yêu cầu access token hợp lệ. Tài khoản phải đang hoạt động và đã xác minh email.
- `isSystemAdmin` là quyền quản trị toàn hệ thống; không lấy quyền từ dữ liệu do client gửi.
- Trong nhóm gia đình, `LEADER` và `MEMBER` đều xem danh sách và thêm thành viên. `LEADER` có thể xóa thành viên, chuyển quyền và xóa nhóm; `MEMBER` có thể tự rời nhóm. Leader không thể rời nhóm; xóa nhóm sẽ gửi thông báo tới các thành viên và xóa dữ liệu thuộc nhóm theo quan hệ cascade.
- Chỉ `LEADER` được phân công người mua: tạo danh sách kèm `assignedToUserId` hoặc đổi người nhận qua endpoint assignee. Thành viên vẫn có thể tạo/quản lý danh sách và mặt hàng không phân công.
- Quyền Admin hệ thống không cho phép đọc hoặc sửa dữ liệu riêng của nhóm nếu Admin không phải thành viên nhóm.
- Category/Food dùng chung, Unit và các API `/admin/*` hiện có chỉ cho System Admin ghi.

## API quản lý tài khoản

Các endpoint dưới đây có tiền tố `/it4788` và yêu cầu Bearer access token của System Admin.

| Method  | Path                               | Mô tả                                                   |
| ------- | ---------------------------------- | ------------------------------------------------------- |
| `GET`   | `/admin/users`                     | Danh sách tài khoản, phân trang                         |
| `GET`   | `/admin/users/:userId`             | Chi tiết tài khoản                                      |
| `PATCH` | `/admin/users/:userId/status`      | Kích hoạt/vô hiệu hóa với body `{"isActive": boolean}`  |
| `PATCH` | `/admin/users/:userId/system-role` | Cấp/thu hồi quyền với body `{"isSystemAdmin": boolean}` |

`GET /admin/users` nhận `page`, `limit` (tối đa 100), `search`, `isActive` và `isSystemAdmin`. Kết quả không bao gồm mật khẩu, token, hay dữ liệu riêng của nhóm.

Chỉ tài khoản đang hoạt động và đã xác minh email mới được cấp quyền Admin. Không thể vô hiệu hóa hoặc hạ quyền Admin đang hoạt động cuối cùng. Các thay đổi quyền thu hồi refresh token; vô hiệu hóa tài khoản cũng thu hồi refresh token. Access token tiếp theo bị từ chối vì trạng thái tài khoản/quyền được đọc lại từ cơ sở dữ liệu.

Hai endpoint `POST /notifications/trigger-expiry-check` và `POST /notifications/trigger-pending-delivery` chỉ bắt buộc Admin trong production; ngoài production, người dùng đã xác thực được phép gọi để kiểm thử/demo.

## API nhóm gia đình

Các endpoint dưới đây có tiền tố `/it4788` và yêu cầu Bearer access token.

| Method   | Path                         | Mô tả                                                                          |
| -------- | ---------------------------- | ------------------------------------------------------------------------------ |
| `GET`    | `/user/group/groups`         | Danh sách nhóm của người dùng                                                  |
| `GET`    | `/user/group`                | Xem thành viên nhóm hiện tại; chọn nhóm bằng `x-group-id` khi thuộc nhiều nhóm |
| `POST`   | `/user/group`                | Tạo nhóm; người tạo trở thành Leader                                           |
| `POST`   | `/user/group/add`            | Leader hoặc Member thêm tài khoản đang hoạt động bằng username                 |
| `DELETE` | `/user/group`                | Leader xóa thành viên khác bằng username và `groupId` tùy chọn                 |
| `DELETE` | `/user/group/leave/:groupId` | Member tự rời nhóm; Leader bị từ chối                                          |
| `DELETE` | `/user/group/:groupId`       | Chỉ Leader xóa nhóm; gửi thông báo tới các Member                              |
| `PATCH`  | `/user/group/role`           | Leader chuyển quyền Leader                                                     |

Xóa nhóm sẽ xóa dữ liệu phụ thuộc nhóm theo cấu hình quan hệ database. Thông báo `GROUP_DELETED` được gửi tới các Member qua dịch vụ push; kết quả gửi thành công/thất bại được trả trong response và ghi log.

## Khởi tạo Admin đầu tiên

Không có tài khoản Admin mặc định và không có endpoint công khai để tự đăng ký quyền Admin. Người vận hành cần xác minh danh tính tài khoản rồi cấp `is_system_admin = true` bằng quy trình quản trị cơ sở dữ liệu được bảo vệ. Sau khi có Admin đầu tiên, sử dụng API ở trên để quản lý các tài khoản Admin tiếp theo. Không đưa câu lệnh khởi tạo chứa thông tin cá nhân hoặc thông tin kết nối vào source control.
