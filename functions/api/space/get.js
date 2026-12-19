import { json, userFromSession, listingView, spaceRole, AD_ID } from '../../../src/lib.js';
// GET ?id=  -> everything an owner or manager sees inside their school or tuition
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const id = new URL(request.url).searchParams.get('id') || ''; if (!AD_ID.test(id)) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const role = await spaceRole(env, u, row); if (!role) return json({ ok: false, error: 'not_found' }, 404);
  const out = { ok: true, role, listing: listingView(row), approved: row.status === 'approved', announcements: [], schedule: [], members: [] };
  if (row.status === 'approved') {
    const a = await env.DB.prepare('SELECT id, author_name, title, body, created_at FROM announcements WHERE listing_id = ? ORDER BY created_at DESC LIMIT 50').bind(id).all();
    out.announcements = (a.results || []).map((r) => ({ id: r.id, author: r.author_name, title: r.title, body: r.body, createdAt: r.created_at }));
    const s = await env.DB.prepare('SELECT id, day, start_time, title, note FROM schedule_items WHERE listing_id = ? ORDER BY created_at ASC LIMIT 100').bind(id).all();
    out.schedule = (s.results || []).map((r) => ({ id: r.id, day: r.day, time: r.start_time, title: r.title, note: r.note }));
    if (role === 'owner') { const m = await env.DB.prepare('SELECT email, created_at FROM listing_members WHERE listing_id = ? ORDER BY created_at ASC LIMIT 50').bind(id).all(); out.members = (m.results || []).map((r) => ({ email: r.email, addedAt: r.created_at })); }
  }
  return json(out, 200, { 'Cache-Control': 'no-store' });
}
