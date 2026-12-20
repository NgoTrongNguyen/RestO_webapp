# RestO

Ứng dụng quản lý nhà hàng RestO. Giao diện React chạy qua Vite, API dùng FastAPI và cơ sở dữ liệu local dùng image chính thức `postgres:17`.

## Chạy local

Mở Docker Desktop và chạy tại thư mục gốc của dự án.

```powershell
docker compose up --build --wait
```

| Thành phần | Địa chỉ mặc định |
| --- | --- |
| Giao diện | http://localhost:5173 |
| Tài liệu API | http://localhost:8001/api/docs |
| Kiểm tra FastAPI và PostgreSQL | http://localhost:8001/api/health |
| Hộp thư xác minh local | http://localhost:8025 |

Giao diện gọi đường dẫn `/api` qua proxy của Vite. Endpoint kiểm tra kết nối thực hiện truy vấn `SELECT 1` trên PostgreSQL và trả HTTP 503 nếu cơ sở dữ liệu không phản hồi.

## Triển khai Vercel

Tệp `vercel.json` build React vào `frontend/dist` và chuyển `/api` tới FastAPI. GitHub Actions chạy kiểm tra build, migration PostgreSQL 17 và API khi có thay đổi trên `dev` hoặc `main`. Sau khi CI thành công, job `deploy-production` tự triển khai commit từ `main` bằng Vercel CLI. Cấu hình GitHub environment `resto-production` dành riêng cho nhánh `main`, với biến `RESTO_VERCEL_ORG_ID`, `RESTO_VERCEL_PROJECT_ID` và secret `RESTO_VERCEL_TOKEN` giới hạn theo project Vercel.

Thiết lập các biến môi trường Production trên Vercel:

| Biến | Giá trị |
| --- | --- |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL online có TLS, ví dụ từ Neon |
| `SMTP_HOST`, `SMTP_PORT` | Máy chủ SMTP gửi email xác minh |
| `SMTP_FROM` | Địa chỉ người gửi được xác thực |
| `SMTP_USER`, `SMTP_PASSWORD` | Thông tin xác thực SMTP nếu cần |
| `SMTP_STARTTLS` | `true` đối với SMTP dùng STARTTLS |

API tự áp dụng migration trước khi xử lý yêu cầu đầu tiên và dùng cookie HTTPS trên Vercel. Tạo tài khoản Admin đầu tiên từ môi trường tin cậy đã cấu hình `DATABASE_URL` bằng `python -m app.auth.bootstrap` (chạy trong thư mục `backend`). Thiết lập SMTP để đăng nhập bằng mã xác minh. Giữ các thông tin kết nối trong môi trường triển khai và tiếp tục dùng Docker Compose với Mailpit khi chạy local.

## Khung phân hệ RESTO

Sau khi đăng nhập, trang tổng quan hiển thị số liệu thực tế theo quyền của tài khoản, gồm doanh thu trong ngày, tình trạng bàn, thực đơn và ca làm. Thanh điều hướng dẫn đến bảy phân hệ theo đặc tả RESTO. `GET /api/modules` trả danh mục phân hệ và `GET /api/modules/{slug}` trả thông tin một phân hệ.

| Ca sử dụng | Phân hệ | Đường dẫn |
| --- | --- | --- |
| UC1 | Thực đơn và danh mục | `/modules/menu` |
| UC2 | Đơn hàng và bàn ăn | `/modules/orders` |
| UC3 | Nhân viên và ca làm | `/modules/staff` |
| UC4 | Kho và nguyên liệu | `/modules/inventory` |
| UC5 | Thanh toán và hóa đơn | `/modules/billing` |
| UC6 | Phân tích tài chính | `/modules/finance` |
| UC7 | Tài khoản và phân quyền | `/modules/accounts` |

## Thực đơn và danh mục (UC1)

Phân hệ Thực đơn cho phép người quản lý thêm, đổi tên và xóa danh mục; thêm, sửa, xóa món ăn cùng giá bán, mô tả, hình ảnh và trạng thái phục vụ. Quản lý kho cũng có thể đổi nhanh trạng thái món sang Hết hàng hoặc Tạm ngừng.

Quy tắc nghiệp vụ:

- Tên món không trùng trong cùng một danh mục; giá bán phải lớn hơn 0.
- Chỉ xóa được danh mục không còn món ăn.
- Hệ thống chặn xóa món đang nằm trong đơn chưa thanh toán và gợi ý chuyển món sang trạng thái Tạm ngừng hoặc Hết hàng.

Quyền truy cập: `menu:read` cho mọi vai trò, `menu:write` cho Admin và Quản lý, `menu:status` cho Admin, Quản lý và Quản lý kho. API nằm dưới `/api/menu` và được ghi tài liệu tại `/api/docs`:

| Phương thức | Đường dẫn | Mô tả |
| --- | --- | --- |
| GET | `/api/menu` | Danh mục kèm danh sách món |
| POST | `/api/menu/categories` | Tạo danh mục |
| PUT | `/api/menu/categories/{id}` | Đổi tên danh mục |
| DELETE | `/api/menu/categories/{id}` | Xóa danh mục trống |
| POST | `/api/menu/items` | Thêm món |
| PUT | `/api/menu/items/{id}` | Sửa món |
| PATCH | `/api/menu/items/{id}/status` | Đổi nhanh trạng thái món |
| DELETE | `/api/menu/items/{id}` | Xóa món |

## Đăng nhập và phân quyền

Sau khi khởi động ứng dụng, tạo tài khoản quản trị đầu tiên bằng lệnh sau. Lệnh hỏi mật khẩu trong terminal nên không cần lưu mật khẩu trong mã nguồn hoặc đặt trên dòng lệnh.

```powershell
docker compose exec backend python -m app.auth.bootstrap
```

Mở giao diện và đăng nhập bằng tài khoản vừa tạo. Lấy mã xác minh tại hộp thư Mailpit trên cổng `8025` khi sử dụng thiết bị mới hoặc khôi phục mật khẩu. Compose chuyển email OTP vào Mailpit mặc định. Để dùng SMTP khác, cấu hình `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_STARTTLS`, cùng `SMTP_USER` và `SMTP_PASSWORD` nếu máy chủ yêu cầu xác thực. Bật `AUTH_COOKIE_SECURE=true` khi phục vụ trang qua HTTPS.

Phiên đăng nhập hết hạn sau 8 giờ. Người dùng có thể xem và thu hồi các phiên của mình. Admin có quyền truy cập mọi phân hệ, quản lý vai trò và đọc nhật ký hoạt động. Quản lý có thể tạo và khóa tài khoản nhân viên phục vụ, thu ngân hoặc quản lý kho. Báo cáo tài chính yêu cầu tài khoản có quyền `finance:read`.

## Đơn hàng và bàn ăn (UC2)

Mở `/modules/orders` sau khi đăng nhập. Màn hình có hai tab: **Phục vụ bàn** (sơ đồ bàn, đặt bàn, gọi món, gửi bếp, chuyển hoặc gộp bàn) và **Bếp và pha chế** (phiếu theo trạng thái, tự làm mới sau vài giây).

| Vai trò | Quyền trong UC2 |
| --- | --- |
| Phục vụ (`waiter`) | Xem bàn, đặt bàn, nhận khách, gọi món, gửi bếp, chuyển hoặc gộp bàn, cập nhật trạng thái món, hủy món chưa chế biến |
| Quản lý, Admin | Thêm các quyền trên, thêm bàn mới và hủy món bếp đang chế biến (kèm lý do) |

Trạng thái bàn: `available` (Trống), `occupied` (Đang phục vụ), `reserved` (Đã đặt), `needs_cleaning` (Chờ dọn). Trạng thái món: `draft` (chưa gửi bếp), `waiting` (chờ chế biến), `preparing`, `ready`, `served`, `cancelled`. Món gửi bếp quá 20 phút chưa xong được đánh dấu trễ.

Một số điểm cần biết khi tích hợp với các phân hệ khác:

- Thực đơn lấy từ bảng `menu_items` của UC1. Chỉ món `available` mới gọi được. Tạo danh mục và món thử tại `/modules/menu` trước khi gọi món.
- Tên món và đơn giá được chụp lại vào `order_items` lúc gọi, nên đơn cũ không đổi khi menu thay đổi.
- Kiểm tra nguyên liệu (UC4) chưa được nối. Hiện chỉ chặn món có trạng thái `sold_out` hoặc `paused`.
- `POST /api/orders/{id}/close` kết thúc đơn và chuyển bàn sang chờ dọn. UC5 sử dụng nghiệp vụ này khi thanh toán thành công.
- Hủy món đang chế biến cần quyền `orders:approve_cancel` (quản lý, Admin) thay cho mã PIN, vì UC7 chưa có PIN.
- UC7 chưa có vai trò bếp, nên phục vụ và quản lý đều cập nhật được trạng thái món trên màn hình bếp.

## Phát triển

- `frontend/src/` chứa giao diện React. Sửa mã ở đây để Vite cập nhật trang.
- `backend/app/routers/` chứa các router FastAPI. Đăng ký router nghiệp vụ mới trong `backend/app/main.py`. Uvicorn tự nạp lại khi mã Python thay đổi.
- `backend/migrations/` chứa các migration SQL. Backend chạy migration theo thứ tự tên tệp khi khởi động và ghi lịch sử vào `schema_migrations`. Migration đầu tiên tạo hai bảng `menu_categories` và `menu_items`; migration `007_menu_management.sql` bổ sung mô tả, thời gian cập nhật và quy tắc trùng tên món theo danh mục.
- `compose.yaml` cấu hình giao diện, API, PostgreSQL và Mailpit. Dữ liệu PostgreSQL nằm trong volume `postgres_data` và được giữ lại khi dừng dự án bằng lệnh bên dưới.

Để thay đổi cấu trúc dữ liệu, thêm tệp SQL đánh số tiếp theo, ví dụ `008_next_migration.sql`, rồi chạy lại `docker compose up --build --wait`. Tên lớp và mã nguồn dùng tiếng Anh theo quy ước của dự án.

API `/api/finance/report` hỗ trợ bộ tham số tiếng Anh mới (`start_date`, `end_date`, `work_shift`) và bộ tham số tiếng Việt đã phát hành. Phản hồi tương ứng với bộ tên tham số mà client sử dụng. Báo cáo sử dụng hóa đơn đã thanh toán từ UC5, xuất Excel qua `/api/finance/report/excel` và cung cấp doanh thu theo ngày cho dashboard qua `/api/finance/overview`. Số khách được ước tính theo sức chứa bàn, chi phí và lợi nhuận trả về `null` khi chưa tích hợp giá vốn từ UC4.

Các cổng mặc định và tài khoản phát triển local có trong `.env.example`. Tạo `.env` từ tệp mẫu nếu cần thay đổi cấu hình. Các biến `POSTGRES_DB`, `POSTGRES_USER` và `POSTGRES_PASSWORD` khởi tạo cơ sở dữ liệu trên volume mới. Khi volume đã có dữ liệu, hãy cập nhật tài khoản trong PostgreSQL trước khi đổi cấu hình kết nối.

```powershell
docker compose logs -f
docker compose exec db psql -U resto -d resto
docker compose down
```

Nếu đã đổi tên người dùng hoặc cơ sở dữ liệu, dùng giá trị tương ứng trong lệnh `psql`. PostgreSQL có thể được truy cập qua lệnh `docker compose exec` hoặc qua mạng Docker nội bộ.
