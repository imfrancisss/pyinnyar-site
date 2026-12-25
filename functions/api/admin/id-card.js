import { json, userFromSession, isAdmin, AD_ID } from '../../../src/lib.js';
// GET ?user=<id>   (admins only) -> the ID photo. Never cached.
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const id = new URL(request.url).searchParams.get('user') || ''; if (!AD_ID.test(id)) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT image FROM id_cards WHERE user_id = ?').bind(id).first();
  return row ? json({ ok: true, image: row.image }, 200, { 'Cache-Control': 'no-store' }) : json({ ok: false, error: 'no_image' }, 404);
}
