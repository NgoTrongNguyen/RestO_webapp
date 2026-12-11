"""DỮ LIỆU MẪU TẠM, dùng cho đến khi có bảng hóa đơn thật."""
from datetime import datetime
from decimal import Decimal

from .enums import WorkShift
from .placeholders import Invoice, InvoiceLine, MenuItem
from .schemas import VIETNAM_TIMEZONE

PHO = MenuItem(id=1, name="Phở bò")
BUN_CHA = MenuItem(id=2, name="Bún chả")
TRA_DA = MenuItem(id=3, name="Trà đá")


def sample_invoices() -> list[Invoice]:
    return [
        Invoice(
            id=1,
            thoi_gian_tt=datetime(2026, 11, 2, 8, 15, tzinfo=VIETNAM_TIMEZONE),
            ca_lam=WorkShift.MORNING,
            so_khach=2,
            doanh_thu=Decimal("150000"),
            chi_phi=Decimal("60000"),
            dong_hoa_don=[InvoiceLine(item=PHO, so_luong=2), InvoiceLine(item=TRA_DA, so_luong=1)],
        ),
        Invoice(
            id=2,
            thoi_gian_tt=datetime(2026, 11, 2, 12, 40, tzinfo=VIETNAM_TIMEZONE),
            ca_lam=WorkShift.AFTERNOON,
            so_khach=4,
            doanh_thu=Decimal("420000"),
            chi_phi=Decimal("170000"),
            dong_hoa_don=[InvoiceLine(item=PHO, so_luong=3), InvoiceLine(item=BUN_CHA, so_luong=1)],
        ),
        Invoice(
            id=3,
            thoi_gian_tt=datetime(2026, 11, 5, 19, 10, tzinfo=VIETNAM_TIMEZONE),
            ca_lam=WorkShift.EVENING,
            so_khach=6,
            doanh_thu=Decimal("980000"),
            chi_phi=Decimal("400000"),
            dong_hoa_don=[
                InvoiceLine(item=BUN_CHA, so_luong=4),
                InvoiceLine(item=PHO, so_luong=2),
                InvoiceLine(item=TRA_DA, so_luong=2),
            ],
        ),
        Invoice(
            id=4,
            thoi_gian_tt=datetime(2026, 11, 10, 19, 45, tzinfo=VIETNAM_TIMEZONE),
            ca_lam=WorkShift.EVENING,
            so_khach=2,
            doanh_thu=Decimal("260000"),
            chi_phi=Decimal("100000"),
            dong_hoa_don=[InvoiceLine(item=BUN_CHA, so_luong=2), InvoiceLine(item=TRA_DA, so_luong=1)],
        ),
        Invoice(
            id=5,
            thoi_gian_tt=datetime(2026, 11, 20, 7, 50, tzinfo=VIETNAM_TIMEZONE),
            ca_lam=WorkShift.MORNING,
            so_khach=1,
            doanh_thu=Decimal("55000"),
            chi_phi=Decimal("20000"),
            dong_hoa_don=[InvoiceLine(item=PHO, so_luong=1)],
        ),
    ]
