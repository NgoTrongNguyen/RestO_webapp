"""DỮ LIỆU MẪU TẠM, dùng cho đến khi có bảng hóa đơn thật."""
from datetime import datetime
from decimal import Decimal

from .enums import CaLam
from .placeholders import SoLuongMon, HoaDon, MonAn
from .schemas import MUI_GIO_VN

PHO = MonAn(id=1, name="Phở bò")
BUN_CHA = MonAn(id=2, name="Bún chả")
TRA_DA = MonAn(id=3, name="Trà đá")


def hoa_don_mau() -> list[HoaDon]:
    return [
        HoaDon(
            id=1,
            thoi_gian_tt=datetime(2026, 11, 2, 8, 15, tzinfo=MUI_GIO_VN),
            ca_lam=CaLam.BUOI_SANG,
            so_khach=2,
            doanh_thu=Decimal("150000"),
            chi_phi=Decimal("60000"),
            dong_hoa_don=[SoLuongMon(item=PHO, so_luong=2), SoLuongMon(item=TRA_DA, so_luong=1)],
        ),
        HoaDon(
            id=2,
            thoi_gian_tt=datetime(2026, 11, 2, 12, 40, tzinfo=MUI_GIO_VN),
            ca_lam=CaLam.BUOI_CHIEU,
            so_khach=4,
            doanh_thu=Decimal("420000"),
            chi_phi=Decimal("170000"),
            dong_hoa_don=[SoLuongMon(item=PHO, so_luong=3), SoLuongMon(item=BUN_CHA, so_luong=1)],
        ),
        HoaDon(
            id=3,
            thoi_gian_tt=datetime(2026, 11, 5, 19, 10, tzinfo=MUI_GIO_VN),
            ca_lam=CaLam.BUOI_TOI,
            so_khach=6,
            doanh_thu=Decimal("980000"),
            chi_phi=Decimal("400000"),
            dong_hoa_don=[
                SoLuongMon(item=BUN_CHA, so_luong=4),
                SoLuongMon(item=PHO, so_luong=2),
                SoLuongMon(item=TRA_DA, so_luong=2),
            ],
        ),
        HoaDon(
            id=4,
            thoi_gian_tt=datetime(2026, 11, 10, 19, 45, tzinfo=MUI_GIO_VN),
            ca_lam=CaLam.BUOI_TOI,
            so_khach=2,
            doanh_thu=Decimal("260000"),
            chi_phi=Decimal("100000"),
            dong_hoa_don=[SoLuongMon(item=BUN_CHA, so_luong=2), SoLuongMon(item=TRA_DA, so_luong=1)],
        ),
        HoaDon(
            id=5,
            thoi_gian_tt=datetime(2026, 11, 20, 7, 50, tzinfo=MUI_GIO_VN),
            ca_lam=CaLam.BUOI_SANG,
            so_khach=1,
            doanh_thu=Decimal("55000"),
            chi_phi=Decimal("20000"),
            dong_hoa_don=[SoLuongMon(item=PHO, so_luong=1)],
        ),
    ]