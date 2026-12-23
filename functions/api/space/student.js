import { json, userFromSession, spaceRole, isLead, normEmail, AD_ID } from '../../../src/lib.js';
// GET ?id=<listingId>&email=<studentEmail> -> student's personal info + ID card (owner, manager or teacher). The ID photo is only sent to the owner and managers, and a parent's ID never leaves the admins.
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const sp = new URL(request.url).searchParams;
  const id = sp.get('id') || ''; const email = normEmail(sp.get('email'));
  if (!AD_ID.test(id) || !email) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(id).first();
  if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const staff = await spaceRole(env, u, row);
  if (!staff) return json({ ok: false, error: 'forbidden' }, 403);
  const mem = await env.DB.prepare('SELECT 1 AS x FROM listing_members WHERE listing_id = ? AND email = ? UNION SELECT 1 AS x FROM class_students WHERE listing_id = ? AND email = ? LIMIT 1').bind(id, email, id, email).first();
  if (!mem) return json({ ok: false, error: 'not_found' }, 404);
  const st = await env.DB.prepare('SELECT id, name, username, email, phone, city, role, grades, subjects, learn_other, goal, avatar, id_status FROM users WHERE lower(email) = ?').bind(email).first();
  if (!st) return json({ ok: false, error: 'not_found' }, 404);
  const card = !isLead(staff) ? null : await env.DB.prepare('SELECT image, doc_type FROM id_cards WHERE user_id = ?').bind(st.id).first();
  let grades = [], subjects = [];
  try { grades = JSON.parse(st.grades || '[]'); } catch (e) {}
  try { subjects = JSON.parse(st.subjects || '[]'); } catch (e) {}
  return json({
    ok: true,
    student: {
      name: st.name || '', username: st.username || '', email: st.email || email, phone: st.phone || '',
      city: st.city || '', role: st.role || 'student', grades, subjects, learnOther: st.learn_other || '',
      goal: st.goal || '', avatar: st.avatar || '', idStatus: st.id_status || 'none',
      canSeeId: isLead(staff), idCard: card ? { image: card.image, docType: card.doc_type || 'id' } : null
    }
  }, 200, { 'Cache-Control': 'no-store' });
}
