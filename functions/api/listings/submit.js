import { json, readJson, userFromSession, validListing, validPhotos, dataImage, verifyListing, rateLimited, noteEvent, sameOrigin, sendMail, savePhotos } from '../../../src/lib.js';

// POST -> saves a school or tuition as 'pending'. Anyone can send one, no account needed.
// It belongs to ownerEmail: after an admin approves it, that email signs in to manage it.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const body = await readJson(request, 11500000); if (!body) return json({ ok: false, error: 'bad_request' }, 400);
  const v = validListing(body); if (v.error) return json({ ok: false, error: v.error }, 400);
  const ph = validPhotos(body.photos); if (ph.error) return json({ ok: false, error: ph.error }, 400);
  const logo = body.logo ? dataImage(body.logo, 1400000) : ''; if (body.logo && !logo) return json({ ok: false, error: 'bad_photos' }, 400);
  const l = v.listing; const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const kEmail = 'listing-email:' + l.ownerEmail, kIp = 'listing-ip:' + ip;
  if (await rateLimited(env, kEmail, 4, 24 * 3600 * 1000) || await rateLimited(env, kIp, 12, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429);
  await noteEvent(env, kEmail); await noteEvent(env, kIp);
  const u = await userFromSession(request, env);
  const id = crypto.randomUUID(); const now = Date.now();
  const checks = await verifyListing(env, l, ph.photos.length, u, id);
  // AUTO_APPROVE=on (a plain Pages variable) publishes a listing at once when every automatic check passes. Off by default.
  const auto = String(env.AUTO_APPROVE || '').toLowerCase() === 'on' && checks.ready && checks.ownerTeacher;
  await env.DB.prepare('INSERT INTO listings (id, user_id, kind, status, checks, name, city, address, phone, email, link, role, details, owner_name, owner_email, photos, photo_n, logo, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, u ? u.id : null, l.kind, auto ? 'approved' : 'pending', JSON.stringify(checks), l.name, l.city, l.address, l.phone, l.email, l.link, l.role, JSON.stringify(l.details), l.ownerName, l.ownerEmail, '[]', ph.photos.length, logo || '', now, now).run();
  await savePhotos(env, id, ph.photos);
  if (auto) await sendMail(env, l.ownerEmail, `Your ${l.kind} is live: ${l.name}`, `Hello ${l.ownerName},\n\nPyinnyar checked "${l.name}" automatically and it is now listed on pyinnyar.app.\n\nTo manage it, open pyinnyar.app, go to Profile and sign in as a teacher with this email (${l.ownerEmail}).`);
  const admin = String(env.ADMIN_EMAILS || '').split(',').map((s) => s.trim()).filter(Boolean)[0];
  if (admin) await sendMail(env, admin, `${auto ? 'Auto-approved' : checks.ready ? 'Ready to approve' : 'New'} ${l.kind}: ${l.name}`, `${l.ownerName} (${l.ownerEmail}) sent a ${l.kind}.\n\nName: ${l.name}\nCity: ${l.city}\n\nOpen pyinnyar.app and sign in with your admin email to review it.`);
  return json({ ok: true, id, status: auto ? 'approved' : 'pending', ready: !!checks.ready });
}
