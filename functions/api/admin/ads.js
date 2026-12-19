import { json, userFromSession, isAdmin, adAdminView, AD_STATUSES } from '../../../src/lib.js';

// GET /api/admin/ads?status=pending|active|paused|rejected|ended|all   (admins only)
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const status = new URL(request.url).searchParams.get('status') || 'pending';
  const rows = status === 'all' ? await env.DB.prepare('SELECT * FROM ads ORDER BY created_at DESC LIMIT 200').all()
    : AD_STATUSES.includes(status) ? await env.DB.prepare('SELECT * FROM ads WHERE status = ? ORDER BY created_at DESC LIMIT 200').bind(status).all() : { results: [] };
  const counts = await env.DB.prepare('SELECT status, COUNT(*) AS n FROM ads GROUP BY status').all();
  const c = {}; (counts.results || []).forEach((r) => { c[r.status] = r.n; });
  return json({ ok: true, ads: (rows.results || []).map(adAdminView), counts: c });
}
