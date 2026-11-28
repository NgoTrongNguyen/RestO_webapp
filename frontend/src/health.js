export async function getHealth() {
  const response = await fetch('/api/health', {
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
  });

  if (!response.ok && response.status !== 503) {
    throw new Error('Không thể kết nối API');
  }

  const health = await response.json();
  if (health.api !== 'ok' || !['ok', 'unavailable'].includes(health.database)) {
    throw new Error('Phản hồi API không hợp lệ');
  }

  return health;
}
