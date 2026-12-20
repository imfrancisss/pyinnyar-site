import { json, readJson, userFromSession, spaceRole, sameOrigin, validDay, validClass, AD_ID } from '../../../src/lib.js';
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
// POST { id, action: add|remove, day, time, title, note | sid }  (owner or manager)
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  if (!(await spaceRole(env, u, row))) return json({ ok: false, error: 'forbidden' }, 403);
  if (row.status !== 'approved') return json({ ok: false, error: 'not_approved' }, 409);
  if (b.action === 'remove') { if (!AD_ID.test(String(b.sid || ''))) return json({ ok: false, error: 'bad_request' }, 400); await env.DB.prepare('DELETE FROM schedule_items WHERE id = ? AND listing_id = ?').bind(b.sid, row.id).run(); return json({ ok: true }); }
  if (b.action !== 'add') return json({ ok: false, error: 'bad_action' }, 400);
  const ed = validDay(b.date); const day = clean(b.day, 30) || ed, title = clean(b.title, 80); if (!day || !title) return json({ ok: false, error: 'bad_text' }, 400);
  const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM schedule_items WHERE listing_id = ?').bind(row.id).first()).n; if (n >= 100) return json({ ok: false, error: 'too_many' }, 400);
  await env.DB.prepare('INSERT INTO schedule_items (id, listing_id, day, start_time, title, note, event_date, grade, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), row.id, day, clean(b.time, 30), title, clean(b.note, 200), ed, validClass(b.grade), Date.now()).run();
  return json({ ok: true });
}
