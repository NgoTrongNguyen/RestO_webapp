import { ApiError, displayError } from '../accountApi.js';

export { displayError };

export async function staffApi(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(`/api/staff${path}`, {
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
      ? payload.detail
      : 'Chưa thể xử lý yêu cầu. Hãy kiểm tra thông tin và thử lại.';
    throw new ApiError(response.status, message);
  }
  return payload;
}

export const ROLE_LABELS = {
  admin: 'Admin',
  manager: 'Quản lý',
  waiter: 'Phục vụ',
  cashier: 'Thu ngân',
  inventory_manager: 'Quản lý kho',
  customer: 'Khách hàng',
};

export function toISODate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(value) {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayLocal() {
  return toISODate(new Date());
}

export function addDays(value, days) {
  const dt = parseISODate(value);
  dt.setDate(dt.getDate() + days);
  return toISODate(dt);
}

export function shiftAnchorDate(value, mode, step) {
  const dt = parseISODate(value);
  if (mode === 'day') {
    dt.setDate(dt.getDate() + step);
  } else if (mode === 'week') {
    dt.setDate(dt.getDate() + step * 7);
  } else {
    const day = dt.getDate();
    dt.setDate(1);
    dt.setMonth(dt.getMonth() + step);
    const maxDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
    dt.setDate(Math.min(day, maxDay));
  }
  return toISODate(dt);
}

export function getWeekDates(anchor) {
  const dt = parseISODate(anchor);
  const mondayOffset = (dt.getDay() + 6) % 7;
  dt.setDate(dt.getDate() - mondayOffset);
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(dt);
    day.setDate(dt.getDate() + index);
    return toISODate(day);
  });
}

export function getMonthGridDates(anchor) {
  const dt = parseISODate(anchor);
  const firstOfMonth = new Date(dt.getFullYear(), dt.getMonth(), 1);
  const lastOfMonth = new Date(dt.getFullYear(), dt.getMonth() + 1, 0);
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const start = new Date(firstOfMonth);
  start.setDate(1 - startOffset);

  const totalDays = startOffset + lastOfMonth.getDate();
  const totalCells = Math.ceil(totalDays / 7) * 7;

  return Array.from({ length: totalCells }, (_, index) => {
    const cell = new Date(start);
    cell.setDate(start.getDate() + index);
    return {
      iso: toISODate(cell),
      dayNumber: cell.getDate(),
      inMonth: cell.getMonth() === dt.getMonth(),
    };
  });
}

export function getViewRange(anchor, mode) {
  if (mode === 'day') {
    return { start: anchor, end: anchor };
  }
  if (mode === 'week') {
    const days = getWeekDates(anchor);
    return { start: days[0], end: days[6] };
  }
  const cells = getMonthGridDates(anchor);
  return { start: cells[0].iso, end: cells[cells.length - 1].iso };
}

export const WEEKDAY_SHORT = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function formatShortDate(value) {
  const dt = parseISODate(value);
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function formatFullDate(value) {
  const dt = parseISODate(value);
  const weekday = WEEKDAY_SHORT[(dt.getDay() + 6) % 7];
  return `${weekday}, ${formatShortDate(value)}/${dt.getFullYear()}`;
}

export function formatRangeLabel(anchor, mode) {
  if (mode === 'day') {
    return formatFullDate(anchor);
  }
  if (mode === 'week') {
    const days = getWeekDates(anchor);
    const endYear = parseISODate(days[6]).getFullYear();
    return `Tuần ${formatShortDate(days[0])} – ${formatShortDate(days[6])}/${endYear}`;
  }
  const dt = parseISODate(anchor);
  return `Tháng ${dt.getMonth() + 1}/${dt.getFullYear()}`;
}

export function formatTime(value) {
  return typeof value === 'string' ? value.slice(0, 5) : '';
}

export function formatDateTime(value) {
  if (!value) return '';
  return new Date(value).toLocaleString('vi-VN');
}

export function formatRoles(roles = []) {
  return roles.map((role) => ROLE_LABELS[role] || role).join(', ');
}
