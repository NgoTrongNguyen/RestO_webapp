import { ApiError } from '../accountApi.js';

// Dùng chung bộ định dạng tiền, ngày giờ và hook làm mới định kỳ của UC2.
export { formatDateTime, formatMoney, usePolling } from '../orders/api.js';

export async function billingApi(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(`/api/billing${path}`, {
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

export const PAYMENT_METHOD = {
  cash: 'Tiền mặt',
  card: 'Thẻ',
  qr: 'Mã QR',
};

export const invoiceCode = (id) => `HD-${String(id).padStart(6, '0')}`;
