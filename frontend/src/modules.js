export async function getModules(slug, signal) {
  const path = slug ? `/api/modules/${encodeURIComponent(slug)}` : '/api/modules';
  const response = await fetch(path, {
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
  });

  if (slug && response.status === 404) return null;
  if (!response.ok) throw new Error('Chưa tải được dữ liệu phân hệ');

  return response.json();
}
