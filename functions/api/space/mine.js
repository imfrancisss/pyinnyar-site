import { json, userFromSession } from '../../../src/lib.js';
// GET -> every school or tuition the signed-in person belongs to (owner, manager, teacher or student) and those of the children they are guardian of, as small cards.
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const em = String(u.email).toLowerCase();
  const own = await env.DB.prepare("SELECT * FROM listings WHERE (owner_email = ? OR user_id = ?) ORDER BY created_at DESC LIMIT 50").bind(em, u.id).all();
  const mem = await env.DB.prepare("SELECT l.*, m.role AS mrole, m.status AS mstatus, m.muted AS muted, m.grade AS mgrade FROM listings l JOIN listing_members m ON m.listing_id = l.id WHERE m.email = ? AND l.status = 'approved' ORDER BY l.created_at DESC LIMIT 50").bind(em).all();
  const seen = new Set(); const rows = [];
  for (const r of own.results || []) { seen.add(r.id); const mm = await env.DB.prepare('SELECT muted FROM listing_members WHERE listing_id = ? AND email = ?').bind(r.id, em).first(); rows.push({ r, role: 'owner', status: r.status, muted: mm ? mm.muted : 0, grade: '' }); }
  for (const r of mem.results || []) if (!seen.has(r.id)) rows.push({ r, role: r.mrole, status: r.mstatus === 'pending' ? 'pending' : r.mstatus === 'rejected' ? 'rejected' : r.status, muted: r.muted, grade: r.mgrade });
  const kids = await env.DB.prepare("SELECT l.*, m.status AS mstatus, m.muted AS muted, c.id AS cid, c.name AS cname FROM guardians g JOIN users c ON c.id = g.child_id JOIN listing_members m ON m.email = lower(c.email) AND m.role = 'student' JOIN listings l ON l.id = m.listing_id WHERE g.guardian_id = ? AND l.status = 'approved' ORDER BY l.created_at DESC LIMIT 100").bind(u.id).all();
  for (const r of kids.results || []) rows.push({ r, role: 'guardian', as: r.cid, childName: r.cname, status: r.mstatus === 'pending' ? 'pending' : r.mstatus === 'rejected' ? 'rejected' : r.status, muted: r.muted, grade: '' });
  const out = [];
  for (const x of rows) {
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM listing_members WHERE listing_id = ? AND role = 'student' AND status = 'active'").bind(x.r.id).first();
    let d = {}; try { d = JSON.parse(x.r.details || '{}'); } catch (e) {}
    out.push({ as: x.as || '', childName: x.childName || '', id: x.r.id, kind: x.r.kind, name: x.r.name, city: x.r.city, role: x.role, status: x.status, muted: !!x.muted, grade: x.grade, students: n ? n.n : 0, type: d.type || '', levels: d.levels || [] });
  }
  return json({ ok: true, schools: out }, 200, { 'Cache-Control': 'no-store' });
}
