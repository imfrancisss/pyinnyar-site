import { json, userFromSession, isAdmin, AD_ID } from '../../../src/lib.js';
// GET ?id=   (admins only) -> the pictures that were sent with a school or tuition
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const id = new URL(request.url).searchParams.get('id') || ''; if (!AD_ID.test(id)) return json({ ok: false, error: 'bad_request' }, 400);
  const r = await env.DB.prepare('SELECT image FROM listing_photos WHERE listing_id = ? ORDER BY pos ASC').bind(id).all();
  return json({ ok: true, photos: (r.results || []).map((x) => x.image) }, 200, { 'Cache-Control': 'no-store' });
}
