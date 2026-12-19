import { json, userFromSession, isAdmin } from '../../../src/lib.js';
// GET (admins only) -> the numbers for the dashboard
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const one = async (sql) => (await env.DB.prepare(sql).first()) || {};
  const users = await env.DB.prepare('SELECT role, COUNT(*) AS n FROM users GROUP BY role').all(); const ur = {}; (users.results || []).forEach((r) => { ur[r.role] = r.n; });
  const ls = await env.DB.prepare('SELECT status, COUNT(*) AS n FROM listings GROUP BY status').all(); const lr = {}; (ls.results || []).forEach((r) => { lr[r.status] = r.n; });
  const ids = await env.DB.prepare("SELECT id_status, COUNT(*) AS n FROM users GROUP BY id_status").all(); const ir = {}; (ids.results || []).forEach((r) => { ir[r.id_status] = r.n; });
  const week = (await one('SELECT COUNT(*) AS n FROM users WHERE created_at > ' + (Date.now() - 7 * 86400000))).n || 0;
  return json({ ok: true, users: { students: ur.student || 0, teachers: ur.teacher || 0, total: (ur.student || 0) + (ur.teacher || 0), thisWeek: week }, listings: { pending: lr.pending || 0, approved: lr.approved || 0, rejected: lr.rejected || 0 }, ids: { review: ir.review || 0, approved: ir.approved || 0, rejected: ir.rejected || 0 } });
}
