import { json, AD_ID } from '../../src/lib.js';

// GET /api/profile?id=<uuid> -> public profile for teachers and visitors.
// Shows name, @username, phone number, role, verification status, levels/subjects, learning goal,
// and approved schools/tuitions associated with this user.
// NEVER returns email address or ID card photo.
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const id = String(url.searchParams.get('id') || '').trim();
  if (!AD_ID.test(id)) return json({ ok: false, error: 'not_found' }, 404);
  const row = await env.DB.prepare(
    'SELECT id, username, birthday, birthday_public, city, role, name, email, phone, grades, subjects, learn_other, goal, id_status, email_verified_at, avatar FROM users WHERE id = ?'
  ).bind(id).first();
  if (!row) return json({ ok: false, error: 'not_found' }, 404);

  let schools = [];
  let tuitions = [];
  try {
    const em = String(row.email || '').toLowerCase();
    const res = await env.DB.prepare(
      "SELECT id, kind, name, city FROM listings WHERE status = 'approved' AND (user_id = ? OR LOWER(owner_email) = ?) ORDER BY created_at DESC LIMIT 20"
    ).bind(row.id, em).all();
    const rows = (res && res.results) || [];
    schools = rows.filter((x) => x.kind === 'school').map((x) => ({ id: x.id, name: x.name, city: x.city || '' }));
    tuitions = rows.filter((x) => x.kind === 'tuition').map((x) => ({ id: x.id, name: x.name, city: x.city || '' }));
  } catch (e) {}

  return json({
    ok: true,
    profile: {
      id: row.id,
      username: row.username || '',
      birthday: row.birthday_public && row.birthday ? row.birthday.slice(5) : '',
      city: row.city || '',
      role: row.role,
      name: row.name,
      phone: row.phone || '',
      grades: JSON.parse(row.grades || '[]'),
      subjects: JSON.parse(row.subjects || '[]'),
      learnOther: row.learn_other || '',
      goal: row.role === 'teacher' ? '' : (row.goal || ''),
      idVerified: row.id_status === 'approved',
      emailVerified: !!row.email_verified_at,
      avatar: row.avatar || '',
      schools,
      tuitions
    }
  });
}
