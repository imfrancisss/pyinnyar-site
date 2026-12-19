import { json, readJson, userFromSession, spaceRole, sameOrigin, normEmail, rateLimited, noteEvent, sendMail, AD_ID } from '../../../src/lib.js';
// POST { id, action: add|remove, email }  (owner only) -> managers can post announcements and edit the schedule
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  if ((await spaceRole(env, u, row)) !== 'owner') return json({ ok: false, error: 'forbidden' }, 403);
  if (row.status !== 'approved') return json({ ok: false, error: 'not_approved' }, 409);
  const email = normEmail(b.email); if (!email) return json({ ok: false, error: 'bad_email' }, 400);
  if (b.action === 'remove') { await env.DB.prepare('DELETE FROM listing_members WHERE listing_id = ? AND email = ?').bind(row.id, email).run(); return json({ ok: true }); }
  if (b.action !== 'add') return json({ ok: false, error: 'bad_action' }, 400);
  if (email === row.owner_email || email === String(u.email).toLowerCase()) return json({ ok: false, error: 'is_owner' }, 400);
  const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM listing_members WHERE listing_id = ?').bind(row.id).first()).n; if (n >= 20) return json({ ok: false, error: 'too_many' }, 400);
  const key = 'member:' + u.id; if (await rateLimited(env, key, 20, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  const had = await env.DB.prepare('SELECT 1 AS x FROM listing_members WHERE listing_id = ? AND email = ?').bind(row.id, email).first();
  if (!had) {
    await env.DB.prepare('INSERT INTO listing_members (listing_id, email, added_by, created_at) VALUES (?, ?, ?, ?)').bind(row.id, email, String(u.email).toLowerCase(), Date.now()).run();
    await sendMail(env, email, `You were added as a manager of ${row.name}`, `Hello,\n\n${u.name} added you as a manager of "${row.name}" on Pyinnyar. Managers can post announcements and update the schedule.\n\nOpen pyinnyar.app, go to Profile, choose "Sign in as a teacher" and use this email (${email}). If you do not have an account yet, create one with this email. The school then shows in your School tab with a Manager tag.\n\nPyinnyar`);
  }
  return json({ ok: true });
}
