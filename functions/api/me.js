import { json, userFromSession, userView, isAdmin } from '../../src/lib.js';
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env);
  return u ? json({ ok: true, user: userView(u), isAdmin: isAdmin(env, u) }) : json({ ok: false }, 401);
}
