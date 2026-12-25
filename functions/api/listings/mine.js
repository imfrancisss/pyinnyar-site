import { LROW, LROWL, json, userFromSession, listingView } from '../../../src/lib.js';
// GET -> the signed-in person's schools and tuition: ones they own (by sign-in email) and ones they manage.
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const em = String(u.email).toLowerCase();
  const own = await env.DB.prepare(`SELECT ${LROW} FROM listings WHERE owner_email = ? OR user_id = ? ORDER BY created_at DESC LIMIT 50`).bind(em, u.id).all();
  const mgr = await env.DB.prepare(`SELECT ${LROWL}, m.role AS mrole FROM listings l JOIN listing_members m ON m.listing_id = l.id WHERE m.email = ? AND m.role != 'student' AND m.status = 'active' AND l.status = 'approved' ORDER BY l.created_at DESC LIMIT 50`).bind(em).all();
  const seen = new Set(); const out = [];
  for (const r of own.results || []) { seen.add(r.id); out.push(Object.assign(listingView(r), { myRole: 'owner' })); }
  for (const r of mgr.results || []) if (!seen.has(r.id)) out.push(Object.assign(listingView(r), { myRole: r.mrole }));
  return json({ ok: true, listings: out });
}
