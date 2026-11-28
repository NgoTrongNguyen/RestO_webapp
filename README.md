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

## Phát triển

- `frontend/src/` chứa giao diện React. Sửa mã ở đây để Vite cập nhật trang.
- `backend/app/` chứa ứng dụng FastAPI và cấu hình kết nối PostgreSQL. Uvicorn tự nạp lại khi mã Python thay đổi.
- `compose.yaml` cấu hình ba dịch vụ. Dữ liệu PostgreSQL nằm trong volume `postgres_data` và được giữ lại khi dừng dự án bằng lệnh bên dưới.

Các cổng mặc định và tài khoản phát triển local có trong `.env.example`. Tạo `.env` từ tệp mẫu nếu cần thay đổi cấu hình. Các biến `POSTGRES_DB`, `POSTGRES_USER` và `POSTGRES_PASSWORD` khởi tạo cơ sở dữ liệu trên volume mới. Khi volume đã có dữ liệu, hãy cập nhật tài khoản trong PostgreSQL trước khi đổi cấu hình kết nối.

```powershell
docker compose logs -f
docker compose exec db psql -U resto -d resto
docker compose down
```

Nếu đã đổi tên người dùng hoặc cơ sở dữ liệu, dùng giá trị tương ứng trong lệnh `psql`. PostgreSQL có thể được truy cập qua lệnh `docker compose exec` hoặc qua mạng Docker nội bộ.
