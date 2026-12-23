import { json, readJson, userFromSession, isAdmin, sameOrigin, AD_ID } from '../../../src/lib.js';
// POST { user, action: approve|reject, note? }  (admins only). Either decision deletes both photos.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.user || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const target = await env.DB.prepare('SELECT id, id_status FROM users WHERE id = ?').bind(b.user).first(); if (!target) return json({ ok: false, error: 'not_found' }, 404);
  if (target.id_status !== 'review') return json({ ok: false, error: 'not_in_review' }, 409);
  const status = b.action === 'approve' ? 'approved' : b.action === 'reject' ? 'rejected' : null; if (!status) return json({ ok: false, error: 'bad_action' }, 400);
  const note = String(b.note == null ? '' : b.note).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, 300);
  await env.DB.prepare('UPDATE users SET id_status = ?, id_note = ? WHERE id = ?').bind(status, status === 'rejected' ? note : '', target.id).run();
  await env.DB.prepare('DELETE FROM id_cards WHERE user_id = ?').bind(target.id).run();
  await env.DB.prepare('DELETE FROM id_cards_parent WHERE user_id = ?').bind(target.id).run();
  return json({ ok: true, status });
}
