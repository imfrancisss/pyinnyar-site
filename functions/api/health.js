export async function onRequestGet({ env }) {
  let db = false; try { await env.DB.prepare('SELECT 1').first(); db = true; } catch (e) {}
  return new Response(JSON.stringify({ ok: true, db, mail: !!(env.BREVO_API_KEY && env.MAIL_FROM) || env.MAIL_MODE === 'log' }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
