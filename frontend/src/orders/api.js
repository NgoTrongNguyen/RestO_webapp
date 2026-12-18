import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, displayError } from '../accountApi.js';

export async function ordersApi(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(`/api/orders${path}`, {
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

/** Tải dữ liệu và làm mới định kỳ. `load` được gọi lại khi `key` đổi hoặc khi gọi `reload`. */
export function usePolling(load, intervalMs, key, onUnauthorized) {
  const [state, setState] = useState({ data: null, error: '' });
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  const unauthorizedRef = useRef(onUnauthorized);
  loadRef.current = load;
  unauthorizedRef.current = onUnauthorized;

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function run() {
      try {
        const data = await loadRef.current(controller.signal);
        if (!controller.signal.aborted) setState({ data, error: '' });
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (failure.status === 401) unauthorizedRef.current?.();
        setState((previous) => ({ ...previous, error: displayError(failure) }));
      }
      if (!controller.signal.aborted) timer = setTimeout(run, intervalMs);
    }
    void run();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [key, tick, intervalMs]);

  const reload = useCallback(() => setTick((previous) => previous + 1), []);
  return [state, reload];
}

export const TABLE_STATUS = {
  available: 'Trống',
  occupied: 'Đang phục vụ',
  reserved: 'Đã đặt',
  needs_cleaning: 'Chờ dọn',
};

export const ITEM_STATUS = {
  draft: 'Chưa gửi bếp',
  waiting: 'Chờ chế biến',
  preparing: 'Đang chế biến',
  ready: 'Đã xong',
  served: 'Đã phục vụ',
  cancelled: 'Đã hủy',
};

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
export const formatMoney = (value) => money.format(Number(value ?? 0));

const dateTime = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
export const formatDateTime = (value) => (value ? dateTime.format(new Date(value)) : '');

export const waitingMinutes = (seconds) => Math.floor((seconds ?? 0) / 60);
