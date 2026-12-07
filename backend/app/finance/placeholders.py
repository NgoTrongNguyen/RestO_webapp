"""LUU Y: day chi la cac lop tam, cac ban viet xong lop thuc don voi mon an thi dung"""

from decimal import Decimal

from pydantic import AwareDatetime, BaseModel, Field

from .enums import CaLam

class MonAn(BaseModel):
    id: int
    name: str

class SoLuongMon(BaseModel):
    item: MonAn
    so_luong: int = Field(gt = 0)

class HoaDon(BaseModel):
    id: int
    thoi_gian_tt: AwareDatetime
    ca_lam: CaLam
    so_khach: int = Field(gt = 0)
    doanh_thu: Decimal = Field(ge = 0)
    chi_phi: Decimal = Field(ge = 0)
    dong_hoa_don: list[SoLuongMon]