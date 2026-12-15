/* Password-checked pages for the client: /seo-report and /hours, one shared password.
   The password is checked here, on the server, like /forms. The text is NOT in this public
   repo: it lives in Netlify Blobs (store "edge-private", keys in PAGES). To update one:
     netlify blobs:set edge-private <key> --input <source file> --force
   Env var: SEO_REPORT_PASSWORD (redeploy after changing it).
   POST { password, page } -> that page as an HTML fragment. */

import { createHash, timingSafeEqual } from 'node:crypto';
import { getStore } from '@netlify/blobs';

const PAGES = new Map([['report', 'seo-report.html'], ['hours', 'hours.html']]);

const hash = (s) => createHash('sha256').update(s).digest();
const reply = (status, body, type = 'text/plain') =>
  new Response(body, { status, headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

export default async (req) => {
  const expected = process.env.SEO_REPORT_PASSWORD?.trim();
  if (!expected) return reply(500, 'Not set up: SEO_REPORT_PASSWORD is missing.');

  let password, page;
  try { ({ password, page = 'report' } = await req.json()); }
  catch { return reply(400, 'Invalid request.'); }

  if (typeof password !== 'string' || !timingSafeEqual(hash(password.trim()), hash(expected))) {
    return reply(401, 'Incorrect password.');
  }

  const key = PAGES.get(page);
  if (!key) return reply(404, 'No such page.');

  try {
    const html = await getStore('edge-private').get(key);
    if (!html) throw new Error(`${key} not found in Blobs`);
    return reply(200, html, 'text/html');
  } catch (err) {
    console.error(err.message);
    return reply(502, 'Could not load the page.');
  }
};

export const config = {
  path: '/api/seo-report',
  method: 'POST',
  // Slows down password guessing
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
