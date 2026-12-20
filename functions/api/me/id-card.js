import { json, readJson, userFromSession, userView, dataImage, sameOrigin, sendMail } from '../../../src/lib.js';
// POST { image }  stores the person's ID card photo privately and puts it in the review queue.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (u.id_status === 'approved') return json({ ok: false, error: 'already_approved' }, 409);
  const b = await readJson(request, 1600000); if (!b) return json({ ok: false, error: 'bad_request' }, 400);
  const img = dataImage(b.image, 1400000); if (!img) return json({ ok: false, error: 'bad_image' }, 400);
  const docType = b.docType === 'passport' ? 'passport' : 'id';
  const now = Date.now();
  await env.DB.prepare('INSERT OR REPLACE INTO id_cards (user_id, image, doc_type, created_at) VALUES (?, ?, ?, ?)').bind(u.id, img, docType, now).run();
  await env.DB.prepare("UPDATE users SET id_status = 'review', id_note = '' WHERE id = ?").bind(u.id).run();
  const admin = String(env.ADMIN_EMAILS || '').split(',').map((s) => s.trim()).filter(Boolean)[0];
  if (admin) await sendMail(env, admin, 'New ID document to review', `${u.name} (${u.role}) added a ${docType === 'passport' ? 'passport' : 'ID card'} photo.\n\nOpen the Admin page on pyinnyar.app, ID cards tab, to review it.`);
  return json({ ok: true, user: userView(await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(u.id).first()) });
}
