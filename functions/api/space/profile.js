import { LROW, json, readJson, userFromSession, spaceRole, isLead, sameOrigin, validListing, dataImage, listingView, countPhotos, savePhotos, cleanText, rateLimited, noteEvent, AD_ID } from '../../../src/lib.js';
// The school's public profile, edited by its owner or manager after approval.
// GET ?id=  -> details + picture ids
// POST { id, action: save, ...listing fields } | { action: addPhoto, image } | { action: removePhoto, photoId } | { action: logo, image|'' }
// POST { id, action: delete, confirm: <exact name> }   owner only: removes the school and everything inside it for good
async function open(request, env, id) {
  const u = await userFromSession(request, env); if (!u) return { err: json({ ok: false, error: 'signin' }, 401) };
  if (!AD_ID.test(String(id || ''))) return { err: json({ ok: false, error: 'bad_request' }, 400) };
  const row = await env.DB.prepare(`SELECT ${LROW} FROM listings WHERE id = ? AND status = 'approved'`).bind(id).first(); if (!row) return { err: json({ ok: false, error: 'not_found' }, 404) };
  const role = await spaceRole(env, u, row); if (!isLead(role)) return { err: json({ ok: false, error: 'forbidden' }, 403) };
  return { u, row, role };
}
const photoIds = async (env, id) => ((await env.DB.prepare('SELECT id FROM listing_photos WHERE listing_id = ? ORDER BY pos ASC').bind(id).all()).results || []).map((x) => x.id);
export async function onRequestGet({ request, env }) {
  const c = await open(request, env, new URL(request.url).searchParams.get('id')); if (c.err) return c.err;
  const l = listingView(c.row);
  return json({ ok: true, role: c.role, hasLogo: !!c.row.haslogo, photos: await photoIds(env, c.row.id), listing: { id: l.id, kind: l.kind, name: l.name, city: l.city, address: l.address, phone: l.phone, email: l.email, link: l.link, details: l.details, updatedAt: l.updatedAt } }, 200, { 'Cache-Control': 'no-store' });
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await readJson(request, 1600000); if (!b) return json({ ok: false, error: 'bad_request' }, 400);
  const c = await open(request, env, b.id); if (c.err) return c.err; const { u, row, role } = c;
  const key = 'schoolprofile:' + u.id; if (await rateLimited(env, key, 200, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  if (b.action === 'save') {
    // the kind and the owner can never be changed from here
    let old = {}; try { old = JSON.parse(row.details || '{}'); } catch (e) {}   // a detail this form does not show is kept
    const v = validListing({ teachers: old.teachers, schedule: old.schedule, other: old.other, ...b, kind: row.kind, role: row.role, ownerName: row.owner_name || u.name, ownerEmail: row.owner_email || u.email }); if (v.error) return json({ ok: false, error: v.error }, 400);
    const l = v.listing;
    await env.DB.prepare('UPDATE listings SET name = ?, city = ?, address = ?, phone = ?, email = ?, link = ?, details = ?, updated_at = ? WHERE id = ?').bind(l.name, l.city, l.address, l.phone, l.email, l.link, JSON.stringify(l.details), Date.now(), row.id).run();
    return json({ ok: true });
  }
  if (b.action === 'addPhoto') {
    const img = dataImage(b.image, 1400000); if (!img) return json({ ok: false, error: 'bad_photos' }, 400);
    const m = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(pos), -1) AS p FROM listing_photos WHERE listing_id = ?').bind(row.id).first(); if (m.n >= 10) return json({ ok: false, error: 'too_many' }, 400);
    await savePhotos(env, row.id, [img], m.p + 1); await countPhotos(env, row.id); return json({ ok: true, photos: await photoIds(env, row.id) });
  }
  if (b.action === 'removePhoto') {
    await env.DB.prepare('DELETE FROM listing_photos WHERE listing_id = ? AND id = ?').bind(row.id, String(b.photoId || '')).run(); await countPhotos(env, row.id); return json({ ok: true, photos: await photoIds(env, row.id) });
  }
  if (b.action === 'logo') {
    const img = b.image ? dataImage(b.image, 1400000) : ''; if (b.image && !img) return json({ ok: false, error: 'bad_photos' }, 400);
    await env.DB.prepare('UPDATE listings SET logo = ?, updated_at = ? WHERE id = ?').bind(img || '', Date.now(), row.id).run(); return json({ ok: true });
  }
  if (b.action === 'delete') {
    if (role !== 'owner') return json({ ok: false, error: 'forbidden' }, 403);
    if (cleanText(b.confirm, 120) !== row.name.trim()) return json({ ok: false, error: 'bad_confirm' }, 400);
    await env.DB.prepare('DELETE FROM listings WHERE id = ?').bind(row.id).run(); return json({ ok: true });
  }
  return json({ ok: false, error: 'bad_action' }, 400);
}
