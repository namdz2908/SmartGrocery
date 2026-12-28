# Tủ lạnh và thông báo — Bàn giao backend (Lê Tuấn Minh)

Tài liệu này mô tả phần backend phụ trách quản lý lô thực phẩm trong tủ lạnh (`FridgeItem`), lịch sử tiêu thụ (`InventoryEvent`), đăng ký token thiết bị (`UserDevice`), và luồng tác vụ định kỳ → `NotificationsService` → FCM (`FirebaseService`).

Mọi endpoint đều nằm dưới tiền tố toàn cục `/it4788` và yêu cầu header `Authorization: Bearer <accessToken>` thông qua `JwtAuthGuard` của Nam.

## 1. Cấu trúc module

```text
src/
├── common/
│   ├── domain/group-domain.service.ts     # Đồng bộ với nhánh Hoàng (giải mã 1 nhóm/user)
│   ├── dto/pagination.dto.ts
│   ├── http/authenticated-request.ts
│   └── utils/date.util.ts                 # Xử lý DATE và múi giờ Asia/Ho_Chi_Minh
├── devices/
│   ├── devices.module.ts
│   ├── devices.controller.ts
│   ├── devices.service.ts
│   └── dto/device.dto.ts
├── fridge/
│   ├── fridge.module.ts
│   ├── fridge.controller.ts
│   ├── fridge.service.ts
│   ├── inventory-events.controller.ts
│   ├── inventory-events.service.ts
│   └── dto/fridge.dto.ts
├── integrations/
│   └── firebase/
│       ├── firebase.module.ts
│       └── firebase.service.ts            # Firebase Admin SDK + chế độ dry-run
└── notifications/
    ├── notifications.module.ts
    ├── notifications.controller.ts
    ├── notifications.service.ts
    ├── dto/notification.dto.ts
    └── jobs/expiry-reminder.job.ts        # Cron nhắc hạn & gửi thông báo PENDING
```

Tính năng thông báo đã đọc dùng thêm cột nullable `notification_logs.read_at` và index `notification_logs_user_unread_idx`, được khai báo trong migration `20261228020000_notification_read_receipts`.

## 2. Xác thực và ngữ cảnh nhóm

- Sử dụng `JwtAuthGuard` từ `src/auth/guards/jwt-auth.guard.ts` và lấy danh tính duy nhất từ `request.user.id`.
- Đồng bộ với `GroupsService` (Nam) và `GroupDomainService` (Hoàng): mỗi tài khoản hiện thuộc tối đa 1 nhóm, controller tự phân giải `{ userId, groupId }` ở phía server (không tin `groupId` từ client).
- Mọi thành viên trong nhóm có quyền xem, thêm, sửa, dùng, bỏ lô thực phẩm. Riêng `DELETE /fridge-items/:id` (xóa lô nhập sai) chỉ cho phép **người tạo lô** hoặc **`LEADER`**.

## 3. API Tủ lạnh (`/it4788/fridge-items`)

| Method | Đường dẫn | Mô tả |
| --- | --- | --- |
| `GET` | `/fridge-items` | Danh sách lô còn hàng (`quantity > 0` mặc định). Hỗ trợ lọc `foodId`, `categoryId`, `search`, `storageLocation`, `status=EXPIRED\|EXPIRING\|FRESH\|NO_EXPIRY`, `expiringWithinDays` (mặc định 3), `includeEmpty`, `sortBy=expiryDate\|addedAt`, `sortOrder=asc\|desc`, `page`, `pageSize` |
| `GET` | `/fridge-items/summary` | Gom theo `(foodId, unitId, customUnit)`: tổng số lượng, số lô, hạn gần nhất, trạng thái hạn |
| `GET` | `/fridge-items/expiring?days=3` | Danh sách lô đã hoặc sắp hết hạn trong `days` ngày tới |
| `GET` | `/fridge-items/:id` | Chi tiết một lô kèm 20 sự kiện tiêu thụ gần nhất |
| `POST` | `/fridge-items` | Thêm một lô mới (`quantity` dạng chuỗi số dương `Decimal(12,3)`, `expiryDate` dạng `YYYY-MM-DD`) |
| `POST` | `/fridge-items/bulk` | Nhập nhiều lô một lần trong cùng transaction (dùng cho luồng nhận hàng sau khi mua sắm) |
| `PATCH` | `/fridge-items/:id` | Cập nhật `expiryDate`, `storageLocation`, `note`, hoặc kiểm kê `quantity` (ghi sự kiện `ADJUSTED` nếu số lượng thay đổi) |
| `POST` | `/fridge-items/:id/consume` | Dùng một phần/toàn bộ lô, ghi sự kiện `CONSUMED` (delta âm) |
| `POST` | `/fridge-items/:id/discard` | Bỏ một phần hoặc toàn bộ lô (bỏ trống `quantity` = bỏ hết). Tự động ghi `EXPIRED` nếu lô đã quá hạn, ngược lại ghi `DISCARDED` |
| `POST` | `/fridge-items/consume-by-food` | Dùng theo `(foodId, unitId hoặc customUnit, quantity)` — tự động trừ dần theo **FEFO** (hết hạn sớm trước), bỏ qua lô quá hạn, rollback nếu không đủ |
| `DELETE` | `/fridge-items/:id` | Xóa lô nhập sai (người tạo hoặc `LEADER`); các bản ghi lịch sử vẫn được giữ lại (`fridgeItemId = null`) |

## 4. API Lịch sử tiêu thụ (`/it4788/inventory-events`)

| Method | Đường dẫn | Mô tả |
| --- | --- | --- |
| `GET` | `/inventory-events` | Lịch sử tiêu thụ/điều chỉnh của nhóm. Lọc theo `foodId`, `fridgeItemId`, `eventType`, `from`, `to`, phân trang |
| `GET` | `/inventory-events/stats?from&to` | Thống kê tổng lượng `consumed`, `discarded`, `expired`, `adjusted` toàn nhóm và theo từng món |

## 5. API Thiết bị (`/it4788/devices`)

| Method | Đường dẫn | Mô tả |
| --- | --- | --- |
| `POST` | `/devices` | Lưu/cập nhật token FCM (`{ fcmToken, platform: "IOS"\|"ANDROID", deviceName? }`). Tự chuyển quyền sở hữu nếu thiết bị đổi tài khoản và xóa `revokedAt` |
| `GET` | `/devices` | Danh sách thiết bị đang hoạt động của người dùng hiện tại |
| `DELETE` | `/devices` | Thu hồi token thiết bị (`{ fcmToken }`) khi người dùng đăng xuất |

## 6. API Thông báo & Luồng Cron → NotificationsService → FCM (`/it4788/notifications`)

| Method | Đường dẫn | Mô tả |
| --- | --- | --- |
| `GET` | `/notifications` | Lịch sử thông báo (`NotificationLog`) của người dùng hiện tại, lọc theo `status`, `notificationType` |
| `GET` | `/notifications/unread-count` | Đếm thông báo `SENT` chưa đọc của người dùng hiện tại |
| `PATCH` | `/notifications/:id/read` | Đánh dấu thông báo `SENT` của chính người dùng hiện tại đã đọc; lặp lại an toàn |
| `POST` | `/notifications/test` | Gửi thử push tới thiết bị của mình (chỉ dev hoặc System Admin trên production) |
| `POST` | `/notifications/trigger-expiry-check` | Kích hoạt quét nhắc hạn thủ công để kiểm thử/demo (dev hoặc System Admin) |
| `POST` | `/notifications/trigger-pending-delivery` | Kích hoạt gửi ngay các thông báo `PENDING` trong hàng đợi |

### Hai tác vụ định kỳ (`ExpiryReminderJob`)

1. **`fridge-expiry-reminder`** (mặc định `0 8 * * *`, múi giờ `Asia/Ho_Chi_Minh`):
   - Tìm mọi lô có `quantity > 0` và hạn sử dụng từ `today - 7 ngày` đến `today + 3 ngày` (cấu hình được qua `EXPIRY_REMINDER_DAYS`, `EXPIRY_MAX_OVERDUE_DAYS`).
   - Gom theo từng nhóm và gửi **1 thông báo gộp (digest) / người / nhóm / ngày** để tránh spam.
   - Chống gửi trùng trong ngày bằng kiểm tra `NotificationLog` (`FRIDGE_EXPIRY_DIGEST`, `PENDING`/`SENT` từ 00:00 theo múi giờ ứng dụng).
   - Tự thu hồi (`revokedAt = now`) các token FCM trả về mã lỗi `registration-token-not-registered` / `invalid-registration-token`.
2. **`pending-notifications-delivery`** (mặc định `*/1 * * * *`):
   - Quét và gửi qua FCM các bản ghi `NotificationLog` đang ở trạng thái `PENDING` do module khác tạo (ví dụ `SHOPPING_LIST_ASSIGNED` từ module mua sắm của Hoàng).

### Chế độ dry-run Firebase

Nếu chưa cấu hình đủ `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FirebaseService` tự chuyển sang chế độ **dry-run**: ghi log tiêu đề/nội dung và trả `providerMessageId = "dry-run-..."` để không làm gián đoạn quá trình phát triển hoặc chạy test.

`SENT` biểu thị FCM chấp nhận ít nhất một lần gửi, không phải xác nhận thiết bị đã hiển thị. Hộp thư chỉ cho người dùng đánh dấu đã đọc những bản ghi `SENT` thuộc chính họ.

## 7. Kiểm thử

```bash
npm install
npx prisma generate --config prisma7.config.ts
npm run build
npm test -- --runInBand
```
