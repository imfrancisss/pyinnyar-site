import { json, AD_ID } from '../../src/lib.js';

// GET /api/profile?id=<uuid> -> public profile for teachers and visitors.
// Shows name, @username, phone number, role, verification status, levels/subjects, and learning goal.
// NEVER returns email address or ID card photo.
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const id = String(url.searchParams.get('id') || '').trim();
  if (!AD_ID.test(id)) return json({ ok: false, error: 'not_found' }, 404);
  const row = await env.DB.prepare(
    'SELECT id, username, role, name, phone, grades, subjects, learn_other, goal, id_status, email_verified_at, avatar FROM users WHERE id = ?'
  ).bind(id).first();
  if (!row) return json({ ok: false, error: 'not_found' }, 404);
  return json({
    ok: true,
    profile: {
      id: row.id,
      username: row.username || '',
      role: row.role,
      name: row.name,
      phone: row.phone || '',
      grades: JSON.parse(row.grades || '[]'),
      subjects: JSON.parse(row.subjects || '[]'),
      learnOther: row.learn_other || '',
      goal: row.role === 'teacher' ? '' : (row.goal || ''),
      idVerified: row.id_status === 'approved',
      emailVerified: !!row.email_verified_at,
      avatar: row.avatar || ''
    }
  });
}
