import { json, readJson, userFromSession, userView, dataImage, sameOrigin, sendMail } from '../../../src/lib.js';
// Two identity photos are possible: the person's own document (who 'self') and a parent's or guardian's (who 'parent'). One of them is enough.
async function docsOf(env, id) {
  const a = await env.DB.prepare('SELECT 1 AS x FROM id_cards WHERE user_id = ?').bind(id).first(); const b = await env.DB.prepare('SELECT 1 AS x FROM id_cards_parent WHERE user_id = ?').bind(id).first();
  return { self: !!a, parent: !!b };
}
// GET -> which photos are on file for me (never the pictures themselves)
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  return json({ ok: true, docs: await docsOf(env, u.id) }, 200, { 'Cache-Control': 'no-store' });
}
// POST { image, docType?, who? }  stores the photo privately and puts the person in the review queue.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (u.id_status === 'approved') return json({ ok: false, error: 'already_approved' }, 409);
  const b = await readJson(request, 1600000); if (!b) return json({ ok: false, error: 'bad_request' }, 400);
  const img = dataImage(b.image, 1400000); if (!img) return json({ ok: false, error: 'bad_image' }, 400);
  const docType = b.docType === 'passport' ? 'passport' : 'id'; const table = b.who === 'parent' ? 'id_cards_parent' : 'id_cards';
  await env.DB.prepare(`INSERT OR REPLACE INTO ${table} (user_id, image, doc_type, created_at) VALUES (?, ?, ?, ?)`).bind(u.id, img, docType, Date.now()).run();
  await env.DB.prepare("UPDATE users SET id_status = 'review', id_note = '' WHERE id = ?").bind(u.id).run();
  const admin = String(env.ADMIN_EMAILS || '').split(',').map((s) => s.trim()).filter(Boolean)[0];
  if (admin && u.id_status !== 'review') await sendMail(env, admin, 'New ID document to review', `${u.name} (${u.role}) added an ID photo.\n\nOpen the Admin page on pyinnyar.app, ID cards tab, to review it.`);
  return json({ ok: true, docs: await docsOf(env, u.id), user: userView(await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(u.id).first()) });
}
