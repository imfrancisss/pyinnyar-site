import { AD_ID } from '../../../src/lib.js';

// GET ?id=&n=&v=  (v = the listing's updatedAt, only there so a changed picture is not served from the cache) -> one picture of an APPROVED school or tuition, as a normal image file (cached by the browser).
export async function onRequestGet({ request, env }) {
  const u = new URL(request.url); const id = u.searchParams.get('id') || ''; const nRaw = u.searchParams.get('n') || '0'; const isLogo = nRaw === 'logo'; const n = parseInt(nRaw, 10);
  if (!AD_ID.test(id) || !(isLogo || (n >= 0 && n < 10))) return new Response('not found', { status: 404 });
  const r = isLogo ? await env.DB.prepare("SELECT logo AS image FROM listings WHERE id = ? AND status = 'approved'").bind(id).first()
    : await env.DB.prepare("SELECT p.image FROM listing_photos p JOIN listings l ON l.id = p.listing_id WHERE p.listing_id = ? AND l.status = 'approved' ORDER BY p.pos ASC LIMIT 1 OFFSET ?").bind(id, n).first();
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec((r && r.image) || '');
  if (!m) return new Response('not found', { status: 404 });
  const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  return new Response(bin, { headers: { 'Content-Type': m[1], 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' } });
}
