import { json, readJson, userFromSession, dataImage, cleanText, sameOrigin, AD_ID } from '../../../src/lib.js';
const list = async (env, id) => ((await env.DB.prepare("SELECT id, title, issuer, year, image != '' AS pic FROM certificates WHERE user_id = ? ORDER BY created_at DESC").bind(id).all()).results || []).map((c) => ({ id: c.id, title: c.title, issuer: c.issuer, year: c.year, hasImage: !!c.pic }));
// GET -> my certificates.  POST { action: 'add', title, issuer?, year?, image? } | { action: 'remove', id }
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  return json({ ok: true, certificates: await list(env, u.id) });
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request, 1600000); if (!b) return json({ ok: false, error: 'bad_request' }, 400);
  if (b.action === 'remove') {
    if (!AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
    await env.DB.prepare('DELETE FROM certificates WHERE id = ? AND user_id = ?').bind(b.id, u.id).run();
  } else if (b.action === 'add') {
    const title = cleanText(b.title, 120); if (!title) return json({ ok: false, error: 'bad_title' }, 400);
    const year = String(b.year || '').trim(); if (year && !/^(19|20)\d\d$/.test(year)) return json({ ok: false, error: 'bad_year' }, 400);
    const img = b.image ? dataImage(b.image, 1400000) : ''; if (img === null) return json({ ok: false, error: 'bad_image' }, 400);
    const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM certificates WHERE user_id = ?').bind(u.id).first()).n; if (n >= 10) return json({ ok: false, error: 'too_many' }, 400);
    await env.DB.prepare('INSERT INTO certificates (id, user_id, title, issuer, year, image, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), u.id, title, cleanText(b.issuer, 120), year, img, Date.now()).run();
  } else return json({ ok: false, error: 'bad_action' }, 400);
  return json({ ok: true, certificates: await list(env, u.id) });
}
