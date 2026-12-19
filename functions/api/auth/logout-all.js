import { json, userFromSession, getCookie, sha256, sameOrigin, COOKIE } from '../../../src/lib.js';

// POST -> signs the current user out from all other devices/browsers while keeping the current session active.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const tok = getCookie(request, COOKIE);
  const curHash = tok ? await sha256(tok) : '';
  const res = await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(u.id, curHash).run();
  const removed = res && res.meta && typeof res.meta.changes === 'number' ? res.meta.changes : 0;
  return json({ ok: true, removed });
}
