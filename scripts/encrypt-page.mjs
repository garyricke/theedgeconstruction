// Publishes a private page as an encrypted file, so the text is unreadable without the password
// even though this repo and the site are public.
// Usage: PAGE_PASSWORD=... node scripts/encrypt-page.mjs <source-fragment.html> <output.html>
// Keep the source out of git (plan/ is untracked).
import { readFileSync, writeFileSync } from 'node:fs';
import { webcrypto as c } from 'node:crypto';

const [src, out] = process.argv.slice(2);
const password = process.env.PAGE_PASSWORD;
if (!src || !out || !password) throw new Error('Need PAGE_PASSWORD, a source file and an output file');

const svg = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const body = readFileSync(src, 'utf8')
  .replaceAll('%CHECK%', svg('<path d="M20 6 9 17l-5-5"/>'))
  .replaceAll('%CLOCK%', svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'))
  .replaceAll('%LIST%', svg('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'));

const ITER = 600000;
const salt = c.getRandomValues(new Uint8Array(16));
const iv = c.getRandomValues(new Uint8Array(12));
const base = await c.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
const key = await c.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const data = new Uint8Array(await c.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(body)));
const b64 = (u) => Buffer.from(u).toString('base64');

const page = readFileSync(new URL('./private-page.template.html', import.meta.url), 'utf8')
  .replace('%PAYLOAD%', () => JSON.stringify({ i: ITER, s: b64(salt), v: b64(iv), d: b64(data) }));
writeFileSync(out, page);
console.log(`${out}: encrypted, ${page.length} bytes`);
