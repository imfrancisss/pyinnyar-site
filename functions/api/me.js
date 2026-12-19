import { json, userFromSession, userView } from '../../src/lib.js';
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env);
  return u ? json({ ok: true, user: userView(u) }) : json({ ok: false }, 401);
}
