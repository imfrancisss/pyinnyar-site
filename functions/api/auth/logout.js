import { json, getCookie, sha256, sessionCookie, sameOrigin, COOKIE } from '../../../src/lib.js';
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const tok = getCookie(request, COOKIE);
  if (/^[a-f0-9]{64}$/.test(tok)) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(tok)).run();
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
}
