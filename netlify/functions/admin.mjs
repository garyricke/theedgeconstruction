/* Admin sign-in and sign-out. See netlify/lib/admin-auth.mjs.
   POST { password } -> 200 and the sign-in cookie, or 401.   POST { signOut: true } -> clears it. */

import { adminReady, isAdminPassword, signInCookie, signOutCookie } from '../lib/admin-auth.mjs';

const reply = (status, cookie) => new Response(null, {
  status, headers: { 'cache-control': 'no-store', ...(cookie && { 'set-cookie': cookie }) },
});

export default async (req) => {
  let body;
  try { body = await req.json(); } catch { return reply(400); }
  if (body?.signOut === true) return reply(204, signOutCookie());
  if (!adminReady()) return reply(500);
  return isAdminPassword(body?.password) ? reply(204, signInCookie()) : reply(401);
};

export const config = {
  path: '/api/admin',
  method: 'POST',
  // Slows down password guessing
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
