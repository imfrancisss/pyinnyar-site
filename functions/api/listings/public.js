import { json } from '../../../src/lib.js';

// GET /api/listings/public -> returns all APPROVED schools and tuition classes for the public Home screen.
// Never exposes owner_email, admin_note, or private review records.
export async function onRequestGet({ env }) {
  try {
    const res = await env.DB.prepare(
      "SELECT id, kind, name, city, address, phone, email, link, details, created_at FROM listings WHERE status = 'approved' ORDER BY created_at DESC LIMIT 200"
    ).all();
    const rows = (res && res.results) || [];
    const listings = rows.map((r) => {
      let d = {};
      try { d = JSON.parse(r.details || '{}'); } catch (e) {}
      return {
        id: r.id,
        kind: r.kind,
        name: r.name,
        city: r.city || '',
        address: r.address || '',
        phone: r.phone || '',
        publicEmail: r.email || '',
        link: r.link || '',
        type: d.type || '',
        levels: Array.isArray(d.levels) ? d.levels : [],
        categories: Array.isArray(d.categories) ? d.categories : [],
        mode: d.mode || 'person',
        subjects: Array.isArray(d.subjects) ? d.subjects : [],
        grades: Array.isArray(d.grades) ? d.grades : [],
        fees: d.fees || '',
        about: d.about || '',
        schedule: d.schedule || ''
      };
    });
    return json({ ok: true, listings }, 200, { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=120' });
  } catch (e) {
    return json({ ok: false, error: 'db_error' }, 500);
  }
}
