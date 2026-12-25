import { json, readJson, sameOrigin, normEmail, cleanText, sha256, rateLimited, noteEvent, sendMail, userFromSession } from '../../src/lib.js';
// POST { name, email, topic, message } -> an email to the first admin. Nothing is stored.
const TOPICS = { question: 'Question', problem: 'Problem', school: 'My school or tuition', book: 'A book in the Library', delete: 'DELETE MY ACCOUNT', other: 'Other' };
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await readJson(request); if (!b) return json({ ok: false, error: 'bad_request' }, 400);
  const u = await userFromSession(request, env); const name = cleanText(b.name, 80), message = cleanText(b.message, 2000), topic = TOPICS[b.topic] ? b.topic : 'other';
  const email = u ? String(u.email).toLowerCase() : normEmail(b.email);   // someone who is logged in can only write as themselves
  if (!email) return json({ ok: false, error: 'bad_email' }, 400); if (!name) return json({ ok: false, error: 'bad_name' }, 400); if (!message && topic !== 'delete') return json({ ok: false, error: 'bad_text' }, 400);
  const key = 'contact:' + (await sha256(request.headers.get('CF-Connecting-IP') || 'unknown')).slice(0, 24); if (await rateLimited(env, key, 5, 3600 * 1000) || await rateLimited(env, 'contact:all', 60, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429);
  await noteEvent(env, key); await noteEvent(env, 'contact:all');
  const admin = String(env.ADMIN_EMAILS || '').split(',').map((s) => s.trim()).filter(Boolean)[0]; if (!admin) return json({ ok: false, error: 'mail_failed' }, 502);
  const sent = await sendMail(env, admin, `Pyin Nyar contact: ${TOPICS[topic]}`, `From: ${name}\nEmail: ${email}${u ? ' (logged in, so this address is real)' : ' (not checked)'}\nAbout: ${TOPICS[topic]}\n\n${message || '(no message)'}\n\nAnswer by writing to ${email}.`);
  return sent ? json({ ok: true }) : json({ ok: false, error: 'mail_failed' }, 502);
}
