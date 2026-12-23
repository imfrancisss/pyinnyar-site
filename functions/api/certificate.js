import { AD_ID, userFromSession, publicFlags } from '../../src/lib.js';
// GET ?id= -> the picture of one certificate: for its owner always, for others only when the owner shows certificates publicly.
export async function onRequestGet({ request, env }) {
  const no = () => new Response('not found', { status: 404 });
  const id = new URL(request.url).searchParams.get('id') || ''; if (!AD_ID.test(id)) return no();
  const c = await env.DB.prepare('SELECT c.image, c.user_id, u.profile_public, u.is_child FROM certificates c JOIN users u ON u.id = c.user_id WHERE c.id = ?').bind(id).first(); if (!c) return no();
  if (c.is_child || !publicFlags(c).certificates) { const v = await userFromSession(request, env); if (!v || v.id !== c.user_id) return no(); }
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(c.image || ''); if (!m) return no();
  return new Response(Uint8Array.from(atob(m[2]), (x) => x.charCodeAt(0)), { headers: { 'Content-Type': m[1], 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}
