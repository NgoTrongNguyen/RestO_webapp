from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/modules", tags=["modules"])


class RestaurantModule(BaseModel):
    code: str
    slug: str
    title: str
    summary: str
    workflows: tuple[str, ...]


MODULES = (
    RestaurantModule(
        code="UC1",
        slug="menu",
        title="Thực đơn và danh mục",
        summary="Quản lý món ăn, giá bán, trạng thái phục vụ và lịch sử gọi món.",
        workflows=(
            "Tạo và chỉnh sửa danh mục, món ăn, đơn giá và hình ảnh.",
            "Cập nhật trạng thái đang phục vụ, hết hàng hoặc tạm ngừng.",
            "Tra cứu hồ sơ và lịch sử gọi món của khách.",
        ),
    ),
    RestaurantModule(
        code="UC2",
        slug="orders",
        title="Đơn hàng và bàn ăn",
        summary="Theo dõi sơ đồ bàn, ghi nhận order và điều phối phiếu chế biến.",
        workflows=(
            "Xem trạng thái bàn, nhận đặt bàn và theo dõi thời gian chờ.",
            "Ghi món, gửi phiếu xuống bếp và theo dõi tiến độ chế biến.",
            "Gọi thêm món, chuyển bàn hoặc gộp bàn.",
        ),
    ),
    RestaurantModule(
        code="UC3",
        slug="staff",
        title="Nhân viên và ca làm",
        summary="Lập lịch, phân công ca làm và thông báo cho nhân viên.",
        workflows=(
            "Xem lịch phân công theo ngày (toàn bộ với quản lý, cá nhân với nhân viên).",
            "Phân công ca làm cho nhiều nhân viên và kiểm tra trùng giờ từng nhân viên.",
            "Gửi và hiển thị thông báo phân ca ngay trên hệ thống và qua email.",
        ),
    ),
    RestaurantModule(
        code="UC4",
        slug="inventory",
        title="Kho và nguyên liệu",
        summary="Theo dõi nhập xuất tồn, định lượng và giá vốn nguyên liệu.",
        workflows=(
            "Ghi nhận các lô nhập và xuất nguyên liệu theo FIFO.",
            "Trừ kho theo định lượng khi bếp xác nhận chế biến.",
            "Kiểm kê và cảnh báo tồn thấp hoặc cận hạn sử dụng.",
        ),
    ),
    RestaurantModule(
        code="UC5",
        slug="billing",
        title="Thanh toán và hóa đơn",
        summary="Kiểm tra đơn, áp dụng ưu đãi, thu tiền và xuất hóa đơn.",
        workflows=(
            "Kiểm tra món đã gọi và áp dụng khuyến mãi.",
            "Thanh toán bằng tiền mặt, thẻ hoặc mã QR.",
            "Tách hóa đơn, in hóa đơn và cập nhật lại trạng thái bàn.",
        ),
    ),
    RestaurantModule(
        code="UC6",
        slug="finance",
        title="Phân tích tài chính",
        summary="Tổng hợp doanh thu, chi phí, lợi nhuận và món bán chạy.",
        workflows=(
            "Chọn khoảng thời gian để tổng hợp dữ liệu kinh doanh.",
            "Xem bảng và biểu đồ doanh thu, chi phí và lợi nhuận.",
            "Xuất báo cáo Excel hoặc PDF.",
        ),
    ),
    RestaurantModule(
        code="UC7",
        slug="accounts",
        title="Tài khoản và phân quyền",
        summary="Quản lý xác thực, quyền theo vai trò và nhật ký hoạt động.",
        workflows=(
            "Đăng nhập và kiểm tra quyền truy cập theo vai trò.",
            "Quản lý tài khoản nhân viên và khôi phục mật khẩu.",
            "Ghi nhật ký hoạt động và bảo vệ tài khoản quản trị cuối cùng.",
        ),
    ),
)
MODULE_BY_SLUG = {module.slug: module for module in MODULES}


@router.get("")
def list_modules() -> tuple[RestaurantModule, ...]:
    return MODULES


@router.get("/{slug}")
def get_module(slug: str) -> RestaurantModule:
    module = MODULE_BY_SLUG.get(slug)
    if module is None:
        raise HTTPException(status_code=404, detail="Restaurant module not found")
    return module
