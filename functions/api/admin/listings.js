import { json, userFromSession, isAdmin, listingView } from '../../../src/lib.js';
// GET ?status=pending|approved|rejected|all   (admins only)
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const status = new URL(request.url).searchParams.get('status') || 'pending';
  const cols = 'SELECT id, user_id, kind, status, name, city, address, phone, email, link, role, details, owner_name, owner_email, photo_n, admin_note, checks, created_at, updated_at FROM listings';
  const rows = ['pending', 'approved', 'rejected'].includes(status) ? await env.DB.prepare(cols + ' WHERE status = ? ORDER BY created_at DESC LIMIT 200').bind(status).all()
    : await env.DB.prepare(cols + ' ORDER BY created_at DESC LIMIT 200').all();
  const counts = await env.DB.prepare('SELECT status, COUNT(*) AS n FROM listings GROUP BY status').all(); const c = {}; (counts.results || []).forEach((r) => { c[r.status] = r.n; });
  return json({ ok: true, counts: c, listings: (rows.results || []).map(listingView) });
}
