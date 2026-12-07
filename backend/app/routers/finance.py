from typing import Annotated

from fastapi import APIRouter, Query

from ..finance.manager import QuanLy
from ..finance.sample_data import hoa_don_mau
from ..finance.schemas import BaoCaoTaiChinh, BoLoc

router = APIRouter(prefix="/finance", tags=["finance"])


@router.get("/report")
def xem_bao_cao(bo_loc: Annotated[BoLoc, Query()]) -> BaoCaoTaiChinh:
    # TẠM: dùng dữ liệu mẫu. Thay bằng hóa đơn đọc từ cơ sở dữ liệu khi có bảng hóa đơn.
    # TẠM: chưa kiểm tra đăng nhập, chờ phân hệ tài khoản.
    return QuanLy().xem_bao_cao(bo_loc, hoa_don_mau())
