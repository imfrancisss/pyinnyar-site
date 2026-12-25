import { LROW, json, readJson, userFromSession, spaceAccess, sameOrigin, rateLimited, noteEvent, cleanText, dataImage, classCtx, parseAud, audVisible, isStaffRole, AD_ID } from '../../../src/lib.js';
// POST { id, aid, action: add|remove, body?, image?, cid? }  (anyone inside the school: owner, teacher or student)
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request, 1600000); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare(`SELECT ${LROW} FROM listings WHERE id = ?`).bind(b.id).first(); if (!row || row.status !== 'approved') return json({ ok: false, error: 'not_found' }, 404);
  const acc = await spaceAccess(env, u, row); if (!acc || acc.role === 'pending' || acc.role === 'rejected') return json({ ok: false, error: 'forbidden' }, 403);
  const me = String(u.email).toLowerCase(); const staff = isStaffRole(acc.role);
  if (b.action === 'remove') {
    if (!AD_ID.test(String(b.cid || ''))) return json({ ok: false, error: 'bad_request' }, 400);
    const c = await env.DB.prepare('SELECT c.author_email, a.audience FROM ann_comments c JOIN announcements a ON a.id = c.announcement_id WHERE c.id = ? AND c.listing_id = ?').bind(b.cid, row.id).first(); if (!c) return json({ ok: false, error: 'not_found' }, 404);
    if (c.author_email !== me) {
      if (!staff) return json({ ok: false, error: 'forbidden' }, 403);
      if (acc.role === 'manager') { const ctx0 = await classCtx(env, row, u, acc.role); const aud0 = parseAud(c.audience); if (!audVisible(aud0.length ? aud0 : ['*'], acc.role, ctx0.mine)) return json({ ok: false, error: 'forbidden' }, 403); }
    }
    await env.DB.prepare('DELETE FROM ann_comments WHERE id = ?').bind(b.cid).run(); return json({ ok: true });
  }
  if (!AD_ID.test(String(b.aid || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const a = await env.DB.prepare('SELECT id, audience FROM announcements WHERE id = ? AND listing_id = ?').bind(b.aid, row.id).first(); if (!a) return json({ ok: false, error: 'not_found' }, 404);
  const ctx = await classCtx(env, row, u, acc.role); const aud = parseAud(a.audience); if (!audVisible(aud.length ? aud : ['*'], acc.role, ctx.see)) return json({ ok: false, error: 'forbidden' }, 403);
  const body = cleanText(b.body, 600); const img = b.image ? dataImage(b.image, 1400000) : '';
  const parentId = AD_ID.test(String(b.parentId || '')) ? String(b.parentId) : '';
  if (b.image && !img) return json({ ok: false, error: 'bad_photos' }, 400);
  if (!body && !img) return json({ ok: false, error: 'bad_text' }, 400);
  const key = 'comment:' + u.id; if (await rateLimited(env, key, 80, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  await env.DB.prepare('INSERT INTO ann_comments (id, announcement_id, listing_id, parent_id, author_email, author_name, body, image, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), a.id, row.id, parentId, me, u.name, body, img || '', Date.now()).run();
  return json({ ok: true });
}
