"""NhanVien và QuanLy. Hiện để rỗng, thuộc tính sẽ do phân hệ Staff (UC3) bổ sung."""
from .placeholders import HoaDon
from .schemas import BoLoc, BaoCaoTaiChinh


class NhanVien():
    """de tam"""


class QuanLy(NhanVien):

    def xem_bao_cao(self, bo_loc: BoLoc, cac_hoa_don: list[HoaDon]) -> BaoCaoTaiChinh:
        return bo_loc.tao_bao_cao(cac_hoa_don)