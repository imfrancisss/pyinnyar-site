import { json, readJson, userFromSession, isAdmin, sameOrigin, listingView, AD_ID, sendMail } from '../../../src/lib.js';
// POST { id, action: approve|reject|pending, note? }   (admins only). Approve and reject email the owner.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const status = b.action === 'approve' ? 'approved' : b.action === 'reject' ? 'rejected' : b.action === 'pending' ? 'pending' : null; if (!status) return json({ ok: false, error: 'bad_action' }, 400);
  const note = String(b.note == null ? '' : b.note).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, 300);
  await env.DB.prepare('UPDATE listings SET status = ?, admin_note = ?, updated_at = ? WHERE id = ?').bind(status, status === 'rejected' ? note : '', Date.now(), row.id).run();
  let mailed = false;
  if (row.owner_email && status !== row.status) {
    if (status === 'approved') mailed = await sendMail(env, row.owner_email, `Your ${row.kind} is approved: ${row.name}`,
      `Hello ${row.owner_name || ''},\n\nGood news. Pyinnyar has checked "${row.name}" and it is approved.\n\nTo manage it, open pyinnyar.app, go to Profile, choose "Sign in as a teacher" and use this same email (${row.owner_email}). If you do not have an account yet, create one with this email. Your ${row.kind} will then show in the School tab with an Owner tag.\n\nPyinnyar`);
    if (status === 'rejected') mailed = await sendMail(env, row.owner_email, `About your ${row.kind}: ${row.name}`,
      `Hello ${row.owner_name || ''},\n\nThank you for sending "${row.name}" to Pyinnyar. We could not approve it yet.${note ? '\n\nReason: ' + note : ''}\n\nYou can send it again with the details fixed from the "Add your school or tuition" link at the bottom of pyinnyar.app.\n\nPyinnyar`);
  }
  return json({ ok: true, mailed, listing: listingView(await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(row.id).first()) });
}
