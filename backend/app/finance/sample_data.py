"""Temporary sample data until real invoice tables are available."""
from datetime import datetime
from decimal import Decimal

from .enums import WorkShift
from .placeholders import Invoice, InvoiceLine, MenuItem
from .schemas import VIETNAM_TIMEZONE

BEEF_PHO = MenuItem(id=1, name="Phở bò")
GRILLED_PORK_NOODLES = MenuItem(id=2, name="Bún chả")
ICED_TEA = MenuItem(id=3, name="Trà đá")


def sample_invoices() -> list[Invoice]:
    return [
        Invoice(
            id=1,
            paid_at=datetime(2026, 11, 2, 8, 15, tzinfo=VIETNAM_TIMEZONE),
            work_shift=WorkShift.MORNING,
            guest_count=2,
            revenue=Decimal("150000"),
            cost=Decimal("60000"),
            lines=[
                InvoiceLine(item=BEEF_PHO, quantity=2),
                InvoiceLine(item=ICED_TEA, quantity=1),
            ],
        ),
        Invoice(
            id=2,
            paid_at=datetime(2026, 11, 2, 12, 40, tzinfo=VIETNAM_TIMEZONE),
            work_shift=WorkShift.AFTERNOON,
            guest_count=4,
            revenue=Decimal("420000"),
            cost=Decimal("170000"),
            lines=[
                InvoiceLine(item=BEEF_PHO, quantity=3),
                InvoiceLine(item=GRILLED_PORK_NOODLES, quantity=1),
            ],
        ),
        Invoice(
            id=3,
            paid_at=datetime(2026, 11, 5, 19, 10, tzinfo=VIETNAM_TIMEZONE),
            work_shift=WorkShift.EVENING,
            guest_count=6,
            revenue=Decimal("980000"),
            cost=Decimal("400000"),
            lines=[
                InvoiceLine(item=GRILLED_PORK_NOODLES, quantity=4),
                InvoiceLine(item=BEEF_PHO, quantity=2),
                InvoiceLine(item=ICED_TEA, quantity=2),
            ],
        ),
        Invoice(
            id=4,
            paid_at=datetime(2026, 11, 10, 19, 45, tzinfo=VIETNAM_TIMEZONE),
            work_shift=WorkShift.EVENING,
            guest_count=2,
            revenue=Decimal("260000"),
            cost=Decimal("100000"),
            lines=[
                InvoiceLine(item=GRILLED_PORK_NOODLES, quantity=2),
                InvoiceLine(item=ICED_TEA, quantity=1),
            ],
        ),
        Invoice(
            id=5,
            paid_at=datetime(2026, 11, 20, 7, 50, tzinfo=VIETNAM_TIMEZONE),
            work_shift=WorkShift.MORNING,
            guest_count=1,
            revenue=Decimal("55000"),
            cost=Decimal("20000"),
            lines=[InvoiceLine(item=BEEF_PHO, quantity=1)],
        ),
    ]
