/* Password-checked pages for the client: /seo-report and /hours, opened by the one
   admin sign-in (netlify/lib/admin-auth.mjs), checked here on the server. The text is NOT in this public
   repo: it lives in Netlify Blobs (store "edge-private", keys in PAGES). To update one:
     netlify blobs:set edge-private <key> --input <source file> --force
   Env var: SEO_REPORT_PASSWORD (redeploy after changing it).
   POST { password?, page } -> that page as an HTML fragment. */

import { getStore } from '@netlify/blobs';
import { adminReady, isAdminPassword, signedIn, signInCookie } from '../lib/admin-auth.mjs';

const PAGES = new Map([['report', 'seo-report.html'], ['hours', 'hours.html']]);

const reply = (status, body, type = 'text/plain', cookie) =>
  new Response(body, { status, headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...(cookie && { 'set-cookie': cookie }) } });

export default async (req) => {
  if (!adminReady()) return reply(500, 'Not set up: SEO_REPORT_PASSWORD or NETLIFY_API_TOKEN is missing.');

  let password, page;
  try { ({ password, page = 'report' } = await req.json()); }
  catch { return reply(400, 'Invalid request.'); }

  const byPassword = isAdminPassword(password);
  if (!byPassword && !signedIn(req)) return reply(401, 'Incorrect password.');

  const key = PAGES.get(page);
  if (!key) return reply(404, 'No such page.');

  try {
    const html = await getStore('edge-private').get(key);
    if (!html) throw new Error(`${key} not found in Blobs`);
    return reply(200, html, 'text/html', byPassword && signInCookie());
  } catch (err) {
    console.error(err.message);
    return reply(502, 'Could not load the page.');
  }
};

export const config = {
  path: '/api/seo-report',
  method: 'POST',
  // Slows down password guessing
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
