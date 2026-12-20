import { json, userFromSession, listingView, spaceAccess, AD_ID } from '../../../src/lib.js';
// GET ?id=  -> the whole school space for someone who belongs to it (owner, teacher/manager or student).
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const id = new URL(request.url).searchParams.get('id') || ''; if (!AD_ID.test(id)) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const acc = await spaceAccess(env, u, row); if (!acc) return json({ ok: false, error: 'not_found' }, 404);
  const role = acc.role; const staff = role === 'owner' || role === 'manager';
  const me = String(u.email).toLowerCase(); const grade = acc.member ? acc.member.grade : '';
  const out = { ok: true, role, grade, muted: acc.member ? !!acc.member.muted : !!((await env.DB.prepare('SELECT muted FROM listing_members WHERE listing_id = ? AND email = ?').bind(id, me).first()) || {}).muted, listing: listingView(row), approved: row.status === 'approved', announcements: [], schedule: [], staff: [], students: [], pending: [] };
  if (row.status !== 'approved' || role === 'pending') return json(out, 200, { 'Cache-Control': 'no-store' });
  const mrows = await env.DB.prepare('SELECT m.email, m.role, m.status, m.grade, u.name, u.avatar FROM listing_members m LEFT JOIN users u ON lower(u.email) = m.email WHERE m.listing_id = ? ORDER BY m.created_at ASC LIMIT 400').bind(id).all();
  const owner = await env.DB.prepare('SELECT name, avatar, email FROM users WHERE lower(email) = ?').bind(String(row.owner_email || '').toLowerCase()).first();
  out.staff.push({ email: String(row.owner_email || '').toLowerCase(), name: (owner && owner.name) || row.owner_name || 'Owner', role: 'owner', avatar: (owner && owner.avatar) || '' });
  for (const m of mrows.results || []) {
    const v = { email: m.email, name: m.name || m.email.split('@')[0], avatar: m.avatar || '', grade: m.grade || '' };
    if (m.role === 'manager' && m.status === 'active') out.staff.push({ ...v, role: 'manager' });
    else if (m.role === 'student' && m.status === 'active') out.students.push(v);
    else if (m.role === 'student' && m.status === 'pending' && staff) out.pending.push(v);
  }
  const a = await env.DB.prepare('SELECT id, author_name, author_email, title, body, grade, image, created_at FROM announcements WHERE listing_id = ? ORDER BY created_at DESC LIMIT 40').bind(id).all();
  const c = await env.DB.prepare('SELECT announcement_id, id, author_name, author_email, body, image, created_at FROM ann_comments WHERE listing_id = ? ORDER BY created_at ASC LIMIT 600').bind(id).all();
  const byAnn = {}; for (const x of c.results || []) (byAnn[x.announcement_id] = byAnn[x.announcement_id] || []).push({ id: x.id, author: x.author_name, mine: x.author_email === me, body: x.body, image: x.image || '', createdAt: x.created_at });
  out.announcements = (a.results || []).filter((r) => staff || !r.grade || r.grade === grade).map((r) => ({ id: r.id, author: r.author_name, mine: r.author_email === me, title: r.title, body: r.body, grade: r.grade || '', image: r.image || '', createdAt: r.created_at, comments: byAnn[r.id] || [] }));
  const s = await env.DB.prepare('SELECT id, day, start_time, title, note, event_date, grade FROM schedule_items WHERE listing_id = ? ORDER BY event_date ASC, start_time ASC LIMIT 200').bind(id).all();
  out.schedule = (s.results || []).filter((r) => staff || !r.grade || r.grade === grade).map((r) => ({ id: r.id, day: r.day, time: r.start_time, title: r.title, note: r.note, date: r.event_date || '', grade: r.grade || '' }));
  return json(out, 200, { 'Cache-Control': 'no-store' });
}
