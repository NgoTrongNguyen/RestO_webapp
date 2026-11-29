const BASE = '/api/inventory';

function errorMessage(body, status) {
  const detail = body?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const field = detail[0].loc?.at(-1);
    return field ? `Dữ liệu không hợp lệ ở trường “${field}”.` : 'Dữ liệu không hợp lệ.';
  }
  return `Yêu cầu thất bại (mã ${status}).`;
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    cache: 'no-store',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.any([signal ?? new AbortController().signal, AbortSignal.timeout(8000)]),
  });

  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(errorMessage(data, response.status));
  return data;
}

export const suppliersApi = {
  list: (signal) => request('/suppliers?include_inactive=true', { signal }),
  create: (body) => request('/suppliers', { method: 'POST', body }),
  update: (id, body) => request(`/suppliers/${id}`, { method: 'PATCH', body }),
};

export const ingredientsApi = {
  list: (signal) => request('/ingredients?include_inactive=true', { signal }),
  create: (body) => request('/ingredients', { method: 'POST', body }),
  update: (id, body) => request(`/ingredients/${id}`, { method: 'PATCH', body }),
};

export const unitConversionsApi = {
  list: (ingredientId, signal) => request(`/unit-conversions?ingredient_id=${ingredientId}`, { signal }),
  create: (body) => request('/unit-conversions', { method: 'POST', body }),
  update: (id, body) => request(`/unit-conversions/${id}`, { method: 'PATCH', body }),
  remove: (id) => request(`/unit-conversions/${id}`, { method: 'DELETE' }),
};

const quantityFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
const factorFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 6 });

export const formatQuantity = (value) => quantityFormat.format(Number(value));
export const formatFactor = (value) => factorFormat.format(Number(value));

/** Đổi chuỗi người dùng gõ (cho phép dấu phẩy thập phân) thành chuỗi số gửi API. */
export function toDecimalString(input) {
  const normalized = String(input).trim().replace(/\s/g, '').replace(',', '.');
  return /^\d+(\.\d+)?$/.test(normalized) ? normalized : null;
}
