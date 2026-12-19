import { json, readJson, userFromSession, isAdmin, sameOrigin, validListing, listingView, AD_ID } from '../../../src/lib.js';
// POST { id, ...all the listing fields, removePhotos?: [index,...] }   (admins only) -> an admin can change every detail
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await readJson(request, 60000); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const v = validListing(b); if (v.error) return json({ ok: false, error: v.error }, 400);
  const l = v.listing; let photos = []; try { photos = JSON.parse(row.photos || '[]'); } catch (e) {}
  if (Array.isArray(b.removePhotos)) { const rm = new Set(b.removePhotos.filter((n) => Number.isInteger(n))); photos = photos.filter((_, i) => !rm.has(i)); }
  await env.DB.prepare('UPDATE listings SET kind = ?, name = ?, city = ?, address = ?, phone = ?, email = ?, link = ?, role = ?, details = ?, owner_name = ?, owner_email = ?, photos = ?, photo_n = ?, updated_at = ? WHERE id = ?')
    .bind(l.kind, l.name, l.city, l.address, l.phone, l.email, l.link, l.role, JSON.stringify(l.details), l.ownerName, l.ownerEmail, JSON.stringify(photos), photos.length, Date.now(), row.id).run();
  return json({ ok: true, listing: listingView(await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(row.id).first()) });
}
