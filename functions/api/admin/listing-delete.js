import { json, readJson, sameOrigin, userFromSession, isAdmin, AD_ID } from '../../../src/lib.js';
// POST { id } (admins only) -> permanently deletes a school or tuition listing.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await readJson(request); const id = b && b.id;
  if (!AD_ID.test(id)) return json({ ok: false, error: 'bad_id' }, 400);
  const r = await env.DB.prepare('DELETE FROM listings WHERE id = ?').bind(id).run();
  if (!r.meta || !r.meta.changes) return json({ ok: false, error: 'not_found' }, 404);
  return json({ ok: true });
}
