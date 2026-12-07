from datetime import date, timedelta, timezone
from decimal import Decimal
from collections import Counter

from pydantic import BaseModel, Field, computed_field, model_validator

from .enums import CaLam
from .placeholders import HoaDon, MonAn

MUI_GIO_VN = timezone(timedelta(hours=7))

class BoLoc(BaseModel):
    ngay_bat_dau: date
    ngay_ket_thuc: date
    ca_lam: CaLam = CaLam.CA_NGAY
    so_khach_min: int = Field(0, ge=0)
    so_khach_max: int | None = Field(None, ge=0)
    gia_hoa_don_min: int = Field(0, ge=0)
    gia_hoa_don_max: int | None = Field(None, ge=0)

    def phu_hop(self, hoa_don: HoaDon) -> bool:
        ngay = hoa_don.thoi_gian_tt.astimezone(MUI_GIO_VN).date()
        if not self.ngay_bat_dau <= ngay <= self.ngay_ket_thuc:
            return False
        if self.ca_lam != CaLam.CA_NGAY and hoa_don.ca_lam != self.ca_lam:
            return False
        if hoa_don.so_khach < self.so_khach_min:
            return False
        if self.so_khach_max is not None and hoa_don.so_khach > self.so_khach_max:
            return False
        if hoa_don.doanh_thu < self.gia_hoa_don_min:
            return False
        if self.gia_hoa_don_max is not None and hoa_don.doanh_thu > self.gia_hoa_don_max:
            return False
        return True

    def tao_bao_cao(self, cac_hoa_don: list) -> "BaoCaoTaiChinh":
        da_chon = [hd for hd in cac_hoa_don if self.phu_hop(hd)]
        return BaoCaoTaiChinh(
            bo_loc=self,
            doanh_thu = sum((hd.doanh_thu for hd in da_chon), Decimal(0)),
            chi_phi = sum((hd.chi_phi for hd in da_chon), Decimal(0)),
            tong_hoa_don = len(da_chon),
            lua_chon_nhieu_nhat = mon_ban_nhieu_nhat(da_chon).name if mon_ban_nhieu_nhat(da_chon) else None
        )


    @model_validator(mode="after")
    def check_ranges(self):
        if self.ngay_bat_dau > self.ngay_ket_thuc:
            raise ValueError("ngay bat dau khong duoc lon hon ngay ket thuc")
        if self.so_khach_max is not None and self.so_khach_min > self.so_khach_max:
            raise ValueError("so khach nho nhat khong duoc lon hon lon nhat")
        if self.gia_hoa_don_max is not None and self.gia_hoa_don_min > self.gia_hoa_don_max:
            raise ValueError("gia tri nho nhat cua hoa don khong the lon hon gia tri lon nhat")
        return self
    

class BaoCaoTaiChinh(BaseModel):
    bo_loc: BoLoc
    doanh_thu: Decimal
    chi_phi: Decimal
    tong_hoa_don: int = Field(ge=0)
    lua_chon_nhieu_nhat: str | None = None

    @computed_field
    @property
    def loi_nhuan(self) -> Decimal:
        return self.doanh_thu - self.chi_phi

def mon_ban_nhieu_nhat(cac_hoa_don: list[HoaDon]) -> MonAn | None:
    """Món có tổng số lượng bán nhiều nhất. Hòa thì lấy món xuất hiện trước."""
    so_luong_theo_ma: Counter[int] = Counter()
    mon_theo_ma: dict[int, MonAn] = {}
    for hd in cac_hoa_don:
        for dong in hd.dong_hoa_don:
            mon_theo_ma.setdefault(dong.item.id, dong.item)
            so_luong_theo_ma[dong.item.id] += dong.so_luong
    if not so_luong_theo_ma:
        return None
    ma_nhieu_nhat, _ = so_luong_theo_ma.most_common(1)[0]
    return mon_theo_ma[ma_nhieu_nhat]
