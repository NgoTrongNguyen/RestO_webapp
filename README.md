# RestO

Bộ khung localhost cho ứng dụng quản lý nhà hàng RestO. Giao diện React chạy qua Vite, API dùng FastAPI và cơ sở dữ liệu dùng image chính thức `postgres:17`.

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

Giao diện gọi đường dẫn `/api` qua proxy của Vite. Endpoint kiểm tra kết nối thực hiện truy vấn `SELECT 1` trên PostgreSQL và trả HTTP 503 nếu cơ sở dữ liệu không phản hồi.

## Khung phân hệ RESTO

Trang chủ dẫn đến bảy màn hình mô tả phạm vi theo đặc tả RESTO. `GET /api/modules` trả danh mục phân hệ và `GET /api/modules/{slug}` trả thông tin một phân hệ. Các màn hình này là điểm bắt đầu để triển khai nghiệp vụ.

| Ca sử dụng | Phân hệ | Đường dẫn |
| --- | --- | --- |
| UC1 | Thực đơn và danh mục | `/modules/menu` |
| UC2 | Đơn hàng và bàn ăn | `/modules/orders` |
| UC3 | Nhân viên và ca làm | `/modules/staff` |
| UC4 | Kho và nguyên liệu | `/modules/inventory` |
| UC5 | Thanh toán và hóa đơn | `/modules/billing` |
| UC6 | Phân tích tài chính | `/modules/finance` |
| UC7 | Tài khoản và phân quyền | `/modules/accounts` |

## Phát triển

- `frontend/src/` chứa giao diện React. Sửa mã ở đây để Vite cập nhật trang.
- `backend/app/routers/` chứa các router FastAPI. Đăng ký router nghiệp vụ mới trong `backend/app/main.py`. Uvicorn tự nạp lại khi mã Python thay đổi.
- `backend/migrations/` chứa các migration SQL. Backend chạy migration theo thứ tự tên tệp khi khởi động và ghi lịch sử vào `schema_migrations`. Migration đầu tiên tạo hai bảng `menu_categories` và `menu_items`.
- `compose.yaml` cấu hình ba dịch vụ. Dữ liệu PostgreSQL nằm trong volume `postgres_data` và được giữ lại khi dừng dự án bằng lệnh bên dưới.

Để thay đổi cấu trúc dữ liệu, thêm tệp SQL đánh số tiếp theo, ví dụ `002_dining_tables.sql`, rồi chạy lại `docker compose up --build --wait`. Tên lớp và mã nguồn dùng tiếng Anh theo quy ước của dự án.

Các cổng mặc định và tài khoản phát triển local có trong `.env.example`. Tạo `.env` từ tệp mẫu nếu cần thay đổi cấu hình. Các biến `POSTGRES_DB`, `POSTGRES_USER` và `POSTGRES_PASSWORD` khởi tạo cơ sở dữ liệu trên volume mới. Khi volume đã có dữ liệu, hãy cập nhật tài khoản trong PostgreSQL trước khi đổi cấu hình kết nối.

```powershell
docker compose logs -f
docker compose exec db psql -U resto -d resto
docker compose down
```

Nếu đã đổi tên người dùng hoặc cơ sở dữ liệu, dùng giá trị tương ứng trong lệnh `psql`. PostgreSQL có thể được truy cập qua lệnh `docker compose exec` hoặc qua mạng Docker nội bộ.
