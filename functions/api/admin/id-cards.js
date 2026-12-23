import { json, userFromSession, isAdmin } from '../../../src/lib.js';
// GET ?status=review|approved|rejected   (admins only) -> people, WITHOUT the photos
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const status = new URL(request.url).searchParams.get('status') || 'review';
  const st = ['review', 'approved', 'rejected'].includes(status) ? status : 'review';
  const rows = await env.DB.prepare('SELECT id, name, occupation, email, phone, id_status, id_note, created_at, (SELECT 1 FROM id_cards c WHERE c.user_id = users.id) AS has_image, (SELECT doc_type FROM id_cards c WHERE c.user_id = users.id) AS doc_type, (SELECT 1 FROM id_cards_parent c WHERE c.user_id = users.id) AS has_parent FROM users WHERE id_status = ? ORDER BY created_at DESC LIMIT 200').bind(st).all();
  const counts = await env.DB.prepare("SELECT id_status, COUNT(*) AS n FROM users WHERE id_status IN ('review','approved','rejected') GROUP BY id_status").all(); const c = {}; (counts.results || []).forEach((r) => { c[r.id_status] = r.n; });
  return json({ ok: true, counts: c, people: (rows.results || []).map((r) => ({ id: r.id, name: r.name, occupation: r.occupation || '', email: r.email, phone: r.phone, status: r.id_status, note: r.id_note || '', hasImage: !!(r.has_image || r.has_parent), hasOwn: !!r.has_image, hasParent: !!r.has_parent, docType: r.doc_type === 'passport' ? 'passport' : 'id', joinedAt: r.created_at })) });
}
