import { json, readJson, sameOrigin, userFromSession, isAdmin, removeOrphanChildren, AD_ID } from '../../../src/lib.js';
// POST { user } (admins only) -> permanently deletes an account (never your own).
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await readJson(request); const id = b && b.user;
  if (!AD_ID.test(id)) return json({ ok: false, error: 'bad_id' }, 400);
  if (id === u.id) return json({ ok: false, error: 'cannot_delete_self' }, 400);
  await removeOrphanChildren(env, id);
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id).run();
  await env.DB.prepare('DELETE FROM id_cards WHERE user_id = ?').bind(id).run();
  await env.DB.prepare('DELETE FROM id_cards_parent WHERE user_id = ?').bind(id).run();
  await env.DB.prepare('DELETE FROM certificates WHERE user_id = ?').bind(id).run();
  const r = await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id).run();
  if (!r.meta || !r.meta.changes) return json({ ok: false, error: 'not_found' }, 404);
  return json({ ok: true });
}
