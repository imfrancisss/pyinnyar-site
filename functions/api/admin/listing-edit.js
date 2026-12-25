import { LROW, json, readJson, userFromSession, isAdmin, sameOrigin, validListing, listingView, countPhotos, AD_ID } from '../../../src/lib.js';
// POST { id, ...all the listing fields, removePhotos?: [index,...] }   (admins only) -> an admin can change every detail
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await readJson(request, 60000); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare(`SELECT ${LROW} FROM listings WHERE id = ?`).bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const v = validListing(b); if (v.error) return json({ ok: false, error: v.error }, 400);
  const l = v.listing;
  if (Array.isArray(b.removePhotos) && b.removePhotos.length) { const rm = new Set(b.removePhotos.filter((n) => Number.isInteger(n))); const ps = (await env.DB.prepare('SELECT id FROM listing_photos WHERE listing_id = ? ORDER BY pos ASC').bind(row.id).all()).results || []; for (let i = 0; i < ps.length; i++) if (rm.has(i)) await env.DB.prepare('DELETE FROM listing_photos WHERE id = ?').bind(ps[i].id).run(); }
  await env.DB.prepare('UPDATE listings SET kind = ?, name = ?, city = ?, address = ?, phone = ?, email = ?, link = ?, role = ?, details = ?, owner_name = ?, owner_email = ?, updated_at = ? WHERE id = ?')
    .bind(l.kind, l.name, l.city, l.address, l.phone, l.email, l.link, l.role, JSON.stringify(l.details), l.ownerName, l.ownerEmail, Date.now(), row.id).run();
  await countPhotos(env, row.id);
  return json({ ok: true, listing: listingView(await env.DB.prepare(`SELECT ${LROW} FROM listings WHERE id = ?`).bind(row.id).first()) });
}
