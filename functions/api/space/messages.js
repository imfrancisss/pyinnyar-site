import { json } from '../../../src/lib.js';

// Direct messages between people in a school were removed on purpose (announcements, calendar and people only).
export async function onRequest() { return json({ ok: false, error: 'gone' }, 410); }
