export const WORK_SHIFTS = [
  { value: 'all_day', label: 'Cả ngày' },
  { value: 'morning', label: 'Buổi sáng' },
  { value: 'afternoon', label: 'Buổi chiều' },
  { value: 'evening', label: 'Buổi tối' },
];

function todayIsoVn() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}

export const DEFAULT_FINANCE_FILTERS = (() => {
  const today = todayIsoVn();
  return {
    start_date: `${today.slice(0, 7)}-01`,
    end_date: today,
    work_shift: 'all_day',
    min_guests: '0',
    max_guests: '',
    min_invoice_amount: '0',
    max_invoice_amount: '',
  };
})();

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

function buildFinanceParams(filters) {
  const params = new URLSearchParams();
  params.set('start_date', filters.start_date);
  params.set('end_date', filters.end_date);
  params.set('work_shift', filters.work_shift || 'all_day');
  params.set('min_guests', filters.min_guests === '' ? '0' : String(filters.min_guests));
  params.set(
    'min_invoice_amount',
    filters.min_invoice_amount === '' ? '0' : String(filters.min_invoice_amount),
  );

  if (filters.max_guests !== '' && filters.max_guests != null) {
    params.set('max_guests', String(filters.max_guests));
  }
  if (filters.max_invoice_amount !== '' && filters.max_invoice_amount != null) {
    params.set('max_invoice_amount', String(filters.max_invoice_amount));
  }
  return params;
}

export async function getFinanceReport(filters, signal) {
  const params = buildFinanceParams(filters);

  const fetchSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(6000)])
    : AbortSignal.timeout(6000);

  const response = await fetch(`/api/finance/report?${params.toString()}`, {
    cache: 'no-store',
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

export async function exportFinanceExcel(filters) {
  const params = buildFinanceParams(filters);
  const response = await fetch(`/api/finance/report/excel?${params.toString()}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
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

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `bao-cao-tai-chinh-${filters.start_date}_${filters.end_date}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function getFinanceReportHistory(limit = 10, signal) {
  const fetchSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(6000)])
    : AbortSignal.timeout(6000);

  const response = await fetch(`/api/finance/reports/history?limit=${encodeURIComponent(limit)}`, {
    cache: 'no-store',
    signal: fetchSignal,
  });

  if (!response.ok) {
    return [];
  }

  return response.json();
}
