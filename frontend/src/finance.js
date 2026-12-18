export const WORK_SHIFTS = [
  { value: 'ca_ngay', label: 'Cả ngày' },
  { value: 'buoi_sang', label: 'Buổi sáng' },
  { value: 'buoi_chieu', label: 'Buổi chiều' },
  { value: 'buoi_toi', label: 'Buổi tối' },
];

export const DEFAULT_FINANCE_FILTERS = {
  ngay_bat_dau: '2026-11-01',
  ngay_ket_thuc: '2026-11-30',
  ca_lam: 'ca_ngay',
  so_khach_min: '0',
  so_khach_max: '',
  gia_hoa_don_min: '0',
  gia_hoa_don_max: '',
};

function extractErrorMessage(payload) {
  if (!payload || !payload.detail) {
    return 'Không thể tải báo cáo tài chính.';
  }
  if (typeof payload.detail === 'string') {
    return payload.detail;
  }
  if (Array.isArray(payload.detail) && payload.detail.length > 0) {
    return payload.detail
      .map((err) => err?.msg || 'Giá trị bộ lọc không hợp lệ.')
      .join('; ');
  }
  return 'Giá trị bộ lọc không hợp lệ.';
}

export async function getFinanceReport(filters, signal) {
  const params = new URLSearchParams();
  params.set('ngay_bat_dau', filters.ngay_bat_dau);
  params.set('ngay_ket_thuc', filters.ngay_ket_thuc);
  params.set('ca_lam', filters.ca_lam || 'ca_ngay');
  params.set('so_khach_min', filters.so_khach_min === '' ? '0' : String(filters.so_khach_min));
  params.set('gia_hoa_don_min', filters.gia_hoa_don_min === '' ? '0' : String(filters.gia_hoa_don_min));

  if (filters.so_khach_max !== '' && filters.so_khach_max != null) {
    params.set('so_khach_max', String(filters.so_khach_max));
  }
  if (filters.gia_hoa_don_max !== '' && filters.gia_hoa_don_max != null) {
    params.set('gia_hoa_don_max', String(filters.gia_hoa_don_max));
  }

  const fetchSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(6000)])
    : AbortSignal.timeout(6000);

  const response = await fetch(`/api/finance/report?${params.toString()}`, {
    cache: 'no-store',
    credentials: 'same-origin',
    signal: fetchSignal,
  });

  if (!response.ok) {
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    throw new Error(extractErrorMessage(payload));
  }

  return response.json();
}
