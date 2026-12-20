import { json, readJson, userFromSession, userView, dataImage, sameOrigin } from '../../../src/lib.js';
// POST { image: 'data:image/jpeg;base64,...' }  sets the profile photo; { image: '' } removes it.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request, 1600000); if (!b) return json({ ok: false, error: 'bad_request' }, 400);
  const img = b.image === '' ? '' : dataImage(b.image, 1400000); if (img === null) return json({ ok: false, error: 'bad_image' }, 400);
  await env.DB.prepare('UPDATE users SET avatar = ? WHERE id = ?').bind(img, u.id).run();
  return json({ ok: true, user: userView(await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(u.id).first()) });
}
