/* Password-checked report page (/seo-report). The password is checked here, on the
   server, like /forms. The report text is NOT in this public repo: it lives in Netlify
   Blobs (store "edge-private", key "seo-report.html"). To update it:
     netlify blobs:set edge-private seo-report.html --input <source file> --force
   Env var: SEO_REPORT_PASSWORD (redeploy after changing it).
   POST { password } -> the report as an HTML fragment. */

import { createHash, timingSafeEqual } from 'node:crypto';
import { getStore } from '@netlify/blobs';

const hash = (s) => createHash('sha256').update(s).digest();
const reply = (status, body, type = 'text/plain') =>
  new Response(body, { status, headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

export default async (req) => {
  const expected = process.env.SEO_REPORT_PASSWORD?.trim();
  if (!expected) return reply(500, 'Not set up: SEO_REPORT_PASSWORD is missing.');

  let password;
  try { ({ password } = await req.json()); }
  catch { return reply(400, 'Invalid request.'); }

  if (typeof password !== 'string' || !timingSafeEqual(hash(password.trim()), hash(expected))) {
    return reply(401, 'Incorrect password.');
  }

  try {
    const html = await getStore('edge-private').get('seo-report.html');
    if (!html) throw new Error('report not found in Blobs');
    return reply(200, html, 'text/html');
  } catch (err) {
    console.error(err.message);
    return reply(502, 'Could not load the report.');
  }
};

export const config = {
  path: '/api/seo-report',
  method: 'POST',
  // Slows down password guessing
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
