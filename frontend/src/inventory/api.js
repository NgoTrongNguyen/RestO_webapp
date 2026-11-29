const BASE = '/api/inventory';

// Tạm thời: mã nhân viên đang thao tác. Khi UC7 có đăng nhập thì lấy từ phiên đăng nhập.
export const CURRENT_STAFF_ID = 1;

const FIELD_LABELS = {
  name: 'Tên',
  code: 'Mã',
  base_unit: 'Đơn vị chuẩn',
  min_stock_level: 'Mức tồn tối thiểu',
  unit: 'Đơn vị',
  factor: 'Hệ số',
  supplier_id: 'Nhà cung cấp',
  ingredient_id: 'Nguyên liệu',
  quantity: 'Số lượng',
  amount: 'Giá tiền',
  manufacture_date: 'NSX',
  expiry_date: 'HSD',
  reason: 'Lý do',
  lines: 'Danh sách hàng',
  note: 'Ghi chú',
};

function errorMessage(body, status) {
  const detail = body?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const loc = detail[0].loc ?? [];
    const field = loc.at(-1);
    const lineIndex = loc[1] === 'lines' && typeof loc[2] === 'number' ? loc[2] : null;
    const label = FIELD_LABELS[field] ?? field;
    const prefix = lineIndex === null ? '' : `Dòng ${lineIndex + 1}: `;
    if (detail[0].type === 'missing') return `${prefix}Thiếu ${label}.`;
    return `${prefix}${label ?? 'Dữ liệu'} không hợp lệ.`;
  }
  return `Yêu cầu thất bại (mã ${status}).`;
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const headers = { 'X-Staff-Id': String(CURRENT_STAFF_ID) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${BASE}${path}`, {
    method,
    cache: 'no-store',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.any([signal ?? new AbortController().signal, AbortSignal.timeout(10000)]),
  });

  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(errorMessage(data, response.status));
  return data;
}

// Xóa chỉ được khi chưa có phiếu nhập nào dùng tới (in_use = false); máy chủ kiểm tra lại.
export const suppliersApi = {
  list: (signal) => request('/suppliers?include_inactive=true', { signal }),
  create: (body) => request('/suppliers', { method: 'POST', body }),
  update: (id, body) => request(`/suppliers/${id}`, { method: 'PATCH', body }),
  remove: (id) => request(`/suppliers/${id}`, { method: 'DELETE' }),
};

export const ingredientsApi = {
  list: (signal) => request('/ingredients?include_inactive=true', { signal }),
  create: (body) => request('/ingredients', { method: 'POST', body }),
  update: (id, body) => request(`/ingredients/${id}`, { method: 'PATCH', body }),
  remove: (id) => request(`/ingredients/${id}`, { method: 'DELETE' }),
};

export const unitConversionsApi = {
  list: (ingredientId, signal) =>
    request(`/unit-conversions?ingredient_id=${ingredientId}&include_inactive=true`, { signal }),
  listActive: (signal) => request('/unit-conversions', { signal }),
  create: (body) => request('/unit-conversions', { method: 'POST', body }),
  update: (id, body) => request(`/unit-conversions/${id}`, { method: 'PATCH', body }),
  remove: (id) => request(`/unit-conversions/${id}`, { method: 'DELETE' }),
};

export const receiptsApi = {
  list: (signal) => request('/receipts?include_cancelled=true', { signal }),
  get: (id, signal) => request(`/receipts/${id}`, { signal }),
  history: (id, signal) => request(`/receipts/${id}/history`, { signal }),
  create: (body) => request('/receipts', { method: 'POST', body }),
  update: (id, body) => request(`/receipts/${id}`, { method: 'PATCH', body }),
  updateLine: (id, lineId, body) => request(`/receipts/${id}/lines/${lineId}`, { method: 'PATCH', body }),
  cancel: (id, body) => request(`/receipts/${id}/cancel`, { method: 'POST', body }),
};

export const batchesApi = {
  list: (signal) => request('/batches', { signal }),
};

// Định dạng hiển thị

const TIME_ZONE = 'Asia/Ho_Chi_Minh';
const quantityFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
const factorFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 6 });
const moneyFormat = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
});

export const formatQuantity = (value) => quantityFormat.format(Number(value));
export const formatFactor = (value) => factorFormat.format(Number(value));
export const formatMoney = (value) => moneyFormat.format(Number(value));
/** Thời điểm (ISO có múi giờ) → ngày theo giờ Việt Nam, dạng 19/10/2026. */
export const formatDate = (iso) => dateFormat.format(new Date(iso));
/** Thời điểm (ISO có múi giờ) → giờ theo giờ Việt Nam, dạng 17:05:36. */
export const formatTime = (iso) => timeFormat.format(new Date(iso));

/** Ngày không có giờ (2026-10-19) → 19/10/2026. */
export function formatDay(isoDate) {
  if (!isoDate) return '';
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

/** Ngày hôm nay theo giờ Việt Nam, dạng 2026-10-19 (dùng cho ô chọn ngày). */
export function todayIso() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date());
}

export function addDays(isoDate, days) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Đọc số người dùng gõ

/** Số lượng: cho phép dấu phẩy hoặc chấm thập phân, tối đa 3 chữ số lẻ. */
export function toDecimalString(input) {
  const normalized = String(input).trim().replace(/\s/g, '').replace(',', '.');
  return /^\d+(\.\d+)?$/.test(normalized) ? normalized : null;
}

export function parseQuantity(input) {
  const value = toDecimalString(input);
  if (value === null || !/^\d+(\.\d{1,3})?$/.test(value) || Number(value) <= 0) return null;
  return value;
}

/** Tiền Việt: dấu chấm ngăn nghìn, dấu phẩy thập phân. "720.000" và "720000" đều là 720000. */
export function parseMoney(input) {
  const text = String(input).trim().replace(/[\s₫đ]/gi, '');
  let value = null;
  if (/^\d+(,\d{1,2})?$/.test(text)) value = text.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(text)) value = text.replace(/\./g, '').replace(',', '.');
  if (value === null || Number(value) <= 0) return null;
  return value;
}

/** Số tiền từ API → chuỗi để sửa trong ô nhập, ví dụ 720000.00 → 720.000. */
export function moneyInput(value) {
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(Number(value));
}

/** Số lượng từ API → chuỗi để sửa trong ô nhập, ví dụ 1234.500 → 1234,5. */
export function quantityInput(value) {
  return formatQuantity(value).replace(/\./g, '');
}

/** Chữ thường, bỏ dấu tiếng Việt để tìm kiếm: "Thịt Bò" → "thit bo". */
export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/** Cộng tiền chính xác tới đồng lẻ (tránh sai số số thực). */
export function sumMoney(values) {
  const cents = values.reduce((total, value) => total + Math.round(Number(value) * 100), 0);
  return cents / 100;
}

export function sumQuantity(values) {
  const thousandths = values.reduce((total, value) => total + Math.round(Number(value) * 1000), 0);
  return thousandths / 1000;
}
