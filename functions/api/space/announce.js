import { LROW, json, readJson, userFromSession, spaceRole, sameOrigin, rateLimited, noteEvent, dataImage, classCtx, checkAudience, parseAud, isLead, AD_ID } from '../../../src/lib.js';
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
// POST { id, action: add|remove, title, body | aid }  (owner, manager, or a teacher for their classes)
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request, 1600000); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare(`SELECT ${LROW} FROM listings WHERE id = ?`).bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const role = await spaceRole(env, u, row); if (!role) return json({ ok: false, error: 'forbidden' }, 403);
  if (row.status !== 'approved') return json({ ok: false, error: 'not_approved' }, 409);
  const ctx = await classCtx(env, row, u, role);
  if (b.action === 'remove') {
    if (!AD_ID.test(String(b.aid || ''))) return json({ ok: false, error: 'bad_request' }, 400);
    const a = await env.DB.prepare('SELECT author_email, audience FROM announcements WHERE id = ? AND listing_id = ?').bind(b.aid, row.id).first(); if (!a) return json({ ok: false, error: 'not_found' }, 404);
    const aud = parseAud(a.audience);
    const mineOnly = !aud.includes('*') && aud.length > 0 && aud.every((k) => ctx.mine.has(k));
    if (!isLead(role) && a.author_email !== String(u.email).toLowerCase() && !mineOnly) return json({ ok: false, error: 'forbidden' }, 403);
    await env.DB.prepare('DELETE FROM announcements WHERE id = ?').bind(b.aid).run(); return json({ ok: true });
  }
  if (b.action !== 'add') return json({ ok: false, error: 'bad_action' }, 400);
  const title = clean(b.title, 80), body = clean(b.body, 1000); if (!title || !body) return json({ ok: false, error: 'bad_text' }, 400);
  const key = 'announce:' + u.id; if (await rateLimited(env, key, 30, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  const aud = checkAudience(b.audience, role, ctx); if (!aud) return json({ ok: false, error: 'bad_audience' }, 403);
  const img = b.image ? dataImage(b.image, 1400000) : ''; if (b.image && !img) return json({ ok: false, error: 'bad_photos' }, 400);
  await env.DB.prepare('INSERT INTO announcements (id, listing_id, author_name, author_email, title, body, grade, audience, image, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), row.id, u.name, String(u.email).toLowerCase(), title, body, '', JSON.stringify(aud), img || '', Date.now()).run();
  return json({ ok: true });
}
