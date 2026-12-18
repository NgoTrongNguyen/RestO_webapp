export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function accountApi(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(`/api${path}`, {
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
      ? payload.detail : 'Chưa thể kết nối với dịch vụ tài khoản.';
    throw new ApiError(response.status, message);
  }
  return payload;
}

export function displayError(error) {
  return error instanceof ApiError ? error.message : 'Chưa thể kết nối. Hãy thử lại.';
}
