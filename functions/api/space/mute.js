import { json, readJson, userFromSession, sameOrigin, actingAs, AD_ID } from '../../../src/lib.js';
// POST { id, muted } -> turn this school's notifications off or on for me (the owner has no row, so it is kept per member only)
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const act = await actingAs(env, u, b.as); if (!act) return json({ ok: false, error: 'forbidden' }, 403); const me = String(act.user.email).toLowerCase();
  const row = await env.DB.prepare('SELECT owner_email FROM listings WHERE id = ?').bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  if (row.owner_email === me) {
    await env.DB.prepare("INSERT OR IGNORE INTO listing_members (listing_id, email, added_by, created_at, role, status) VALUES (?, ?, ?, ?, 'owner', 'active')").bind(b.id, me, me, Date.now()).run();
  }
  await env.DB.prepare('UPDATE listing_members SET muted = ? WHERE listing_id = ? AND email = ?').bind(b.muted ? 1 : 0, b.id, me).run();
  return json({ ok: true, muted: !!b.muted });
}
