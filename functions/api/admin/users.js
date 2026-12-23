import { json, userFromSession, isAdmin } from '../../../src/lib.js';
// GET (admins only) -> the newest 200 accounts (no photos)
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const rows = await env.DB.prepare('SELECT id, name, occupation, email, phone, id_status, created_at FROM users WHERE is_child = 0 ORDER BY created_at DESC LIMIT 200').all();
  return json({ ok: true, people: (rows.results || []).map((r) => ({ id: r.id, name: r.name, occupation: r.occupation || '', email: r.email, phone: r.phone, idStatus: r.id_status, joinedAt: r.created_at })) });
}
