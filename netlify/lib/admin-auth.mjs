/* One admin sign-in for every internal page. The admin password is SEO_REPORT_PASSWORD.
   A correct password gets a signed cookie that browser code can't read; /api/admin,
   /api/seo-report and /forms all accept it. NETLIFY_API_TOKEN is part of the signing key so
   the password can't be worked out from a cookie. Changing either one signs everybody out. */

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE = 'edge_admin';
const DAYS = 30;

const hash = (s) => createHash('sha256').update(s).digest();
const same = (a, b) => timingSafeEqual(hash(a), hash(b));
const password = () => process.env.SEO_REPORT_PASSWORD?.trim();

export const adminReady = () => Boolean(password() && process.env.NETLIFY_API_TOKEN);

export const isAdminPassword = (given) =>
  adminReady() && typeof given === 'string' && same(given.trim(), password());

const sign = (expires) =>
  createHmac('sha256', hash(`${process.env.NETLIFY_API_TOKEN}\n${password()}`)).update(`admin:${expires}`).digest('hex');

export function signedIn(req) {
  if (!adminReady()) return false;
  const value = (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  const [expires, mac] = (value || '').slice(COOKIE.length + 1).split('.');
  return Boolean(mac) && Number(expires) > Date.now() && same(mac, sign(expires));
}

const cookie = (value, maxAge) =>
  `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;

export function signInCookie() {
  const expires = Date.now() + DAYS * 86400000;
  return cookie(`${expires}.${sign(expires)}`, DAYS * 86400);
}

export const signOutCookie = () => cookie('', 0);
