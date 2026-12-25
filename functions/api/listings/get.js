import { LROW, json, AD_ID, listingView } from '../../../src/lib.js';

// GET ?id=  -> the public page of ONE approved school or tuition (no owner email, no admin notes).
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!AD_ID.test(id)) return json({ ok: false, error: 'not_found' }, 404);
  const r = await env.DB.prepare(`SELECT ${LROW} FROM listings WHERE id = ? AND status = 'approved'`).bind(id).first();
  if (!r) return json({ ok: false, error: 'not_found' }, 404);
  const v = listingView(r); const d = v.details || {};
  // only what was sent to the whole school is public; class announcements and events stay inside the school
  const WHOLE = '["*"]';
  const a = await env.DB.prepare('SELECT title, body, created_at FROM announcements WHERE listing_id = ? AND audience = ? ORDER BY created_at DESC LIMIT 10').bind(id, WHOLE).all();
  const s = await env.DB.prepare('SELECT day, start_time, title, note FROM schedule_items WHERE listing_id = ? AND audience = ? ORDER BY created_at ASC LIMIT 40').bind(id, WHOLE).all();
  const cl = await env.DB.prepare("SELECT key, name FROM classes WHERE listing_id = ? AND parent = '' ORDER BY created_at ASC, name ASC LIMIT 60").bind(id).all();
  return json({
    ok: true, classes: cl.results || [],
    listing: { id: v.id, kind: v.kind, name: v.name, city: v.city, address: v.address, phone: v.phone, email: v.email, link: v.link, photoCount: v.photoCount, v: v.updatedAt || 0, hasLogo: !!r.haslogo,
      type: d.type || '', levels: d.levels || [], categories: d.categories || [], mode: d.mode || '', subjects: d.subjects || [], grades: d.grades || [],
      fees: d.fees || '', about: d.about || '', schedule: d.schedule || '', teachers: d.teachers || '', other: d.other || '' },
    announcements: (a.results || []).map((x) => ({ title: x.title, body: x.body, createdAt: x.created_at })),
    schedule: (s.results || []).map((x) => ({ day: x.day, time: x.start_time, title: x.title, note: x.note }))
  }, 200, { 'Cache-Control': 'public, max-age=60' });
}
