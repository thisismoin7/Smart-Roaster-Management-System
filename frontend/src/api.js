const BASE = import.meta.env.VITE_API_URL || '';

// Every call carries the month so the server can return that month's view model.
export async function api(method, path, month, body) {
  const url = BASE + path + (path.includes('?') ? '&' : '?') + 'month=' + month;
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
}
export const csvUrl = (month) => `${BASE}/api/roster/csv?month=${month}&download=1`;
