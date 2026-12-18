import { ApiError } from '../accountApi.js';

export async function menuApi(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(`/api/menu${path}`, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (response.status === 204) return undefined;

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof payload?.detail === 'string'
      ? payload.detail : 'Chưa thể xử lý yêu cầu. Hãy kiểm tra thông tin và thử lại.';
    throw new ApiError(response.status, message);
  }
  return payload;
}

export const ITEM_STATUS = {
  available: 'Đang phục vụ',
  sold_out: 'Hết hàng',
  paused: 'Tạm ngừng',
};

const money = new Intl.NumberFormat('vi-VN', {
  style: 'currency', currency: 'VND', maximumFractionDigits: 0,
});

export const formatMoney = (value) => money.format(Number(value ?? 0));

export { displayError } from '../accountApi.js';
