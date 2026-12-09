/* ===========================================================================
   Netlify Function: submission-created
   Emails every website form submission through Resend (same setup as Unified
   Wire and Phil's Collision).

   The filename is what connects it: Netlify runs a function with this exact
   name each time a form submission passes its spam filter. Netlify Forms still
   stores the submission; this only replaces the notification email, so the
   Edge's inboxes don't have to be a Netlify team member, and every delivery
   shows up, per recipient, in Resend -> Emails. Staff can also read every
   submission at /forms (netlify/functions/forms.mjs).

   Required env var (Netlify -> Site configuration -> Environment variables):
     RESEND_API_KEY - sending-only key for websiteformrequests.com; mark secret

   To change who receives what, edit RECIPIENTS below.
   =========================================================================== */

import { connectLambda } from '@netlify/blobs';
import { triageSubmission } from '../lib/triage.mjs';

const FROM ='The Edge Construction Website <forms@websiteformrequests.com>';
const SITE = 'theedgeconstructionco.com';

const GARY = 'gary.ricke@orbisdesign.com';
// The recipients Netlify's own notifications listed (April 2026): Bill on
// every form, Brian on job applications.
const BILL = 'bill@theedgeconstructionco.com';
const BRIAN = 'brian.d@theedgeconstructionco.com';

const RECIPIENTS = {
  'bid-request': [BILL, GARY],
  'contact-popup': [BILL, GARY],
  'job-application': [BILL, BRIAN, GARY],
};

// A form missing from the list above still gets delivered, never dropped
const FALLBACK = [BILL, GARY];

// Forms that keep their own Netlify email notification instead (none yet)
const SKIP = new Set([]);

const SUBJECT_LABEL = {
  'bid-request': 'New bid request',
  'contact-popup': 'New website message',
  'job-application': 'New job application',
};

// A submission whose name starts with this goes only to Gary, so the whole path
// can be tested on the live site without emailing the shop.
const TEST_MARKER = 'ORBIS-TEST';

// Netlify adds these to every submission; they're noise for staff
const HIDDEN = new Set(['ip', 'user_agent', 'referrer', 'bot-field', 'form-name']);

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const isFile = (v) => v && typeof v === 'object' && typeof v.url === 'string';
const isEmail = (v) => typeof v === 'string' && /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(v.trim());
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function titleCase(name) {
  return String(name).replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// The submission as ordered rows, in the form's own field order
function rowsFrom(payload) {
  const data = payload.data || {};
  const ordered = (payload.ordered_human_fields || []).map((f) => f.name);
  const names = [...new Set([...ordered, ...Object.keys(data)])].filter((n) => !HIDDEN.has(n));
  const titles = Object.fromEntries((payload.ordered_human_fields || []).map((f) => [f.name, f.title]));

  return names
    .map((name) => {
      const value = data[name];
      const label = String(titles[name] || titleCase(name)).replace(/\s+/g, ' ').trim();
      if (isFile(value)) return { label, file: value };
      if (value == null || value === '') return null;
      return { label, value: Array.isArray(value) ? value.join(', ') : String(value) };
    })
    .filter(Boolean);
}

// Who sent it. Each Edge form names its person differently.
function senderName(data) {
  const full = [data['first-name'], data['last-name']].filter(Boolean).join(' ');
  return String(data.name || data['contact-name'] || full || '').replace(/\s+/g, ' ').trim();
}

function buildEmail(payload, rows) {
  const form = payload.form_name || 'form';
  const data = payload.data || {};
  const company = String(data['company-name'] || '').trim();
  const person = senderName(data) || data.email || 'Website visitor';
  const who = company && company !== person ? `${person}, ${company}` : person;
  const subject = `${SUBJECT_LABEL[form] || `New ${titleCase(form)} submission`}: ${who}`.slice(0, 200);

  const files = rows.filter((r) => r.file);
  const replyNote = isEmail(data.email)
    ? 'Reply to this email to answer them directly.'
    : 'No email given, so call them back at the number above.';
  const fileNote = (r) => `${r.file.filename || 'File'} (attached, and in Netlify Forms)`;

  const htmlRows = rows.map((r) => `
    <tr>
      <td valign="top" style="padding:10px 16px 10px 0;border-top:1px solid #dce3ed;color:#4a5568;font-size:14px;width:130px">${esc(r.label)}</td>
      <td valign="top" style="padding:10px 0;border-top:1px solid #dce3ed;color:#1a2535;font-size:15px;white-space:pre-wrap">${esc(r.file ? fileNote(r) : r.value)}</td>
    </tr>`).join('');

  const html = `<!DOCTYPE html>
<html><body style="margin:0;padding:24px;background:#ffffff;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
    <tr><td style="font-size:20px;font-weight:bold;color:#1164C2;padding-bottom:16px">${esc(subject)}</td></tr>
    <tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${htmlRows}</table></td></tr>
    <tr><td style="padding-top:20px;border-top:1px solid #dce3ed;color:#4a5568;font-size:13px">
      Sent from the ${esc(titleCase(form))} form on ${SITE}. ${replyNote}
    </td></tr>
  </table>
</body></html>`;

  const text = [
    subject,
    '',
    ...rows.map((r) => `${r.label}: ${r.file ? fileNote(r) : r.value}`),
    '',
    `Sent from the ${titleCase(form)} form on ${SITE}. ${replyNote}`,
  ].join('\n');

  const attachments = files.map((r) => ({ path: r.file.url, filename: r.file.filename || 'attachment' }));
  const replyTo = isEmail(data.email) ? data.email.trim() : undefined;

  return { subject, html, text, attachments, replyTo };
}

async function post(body, idempotencyKey, apiKey) {
  // Resend limits requests per second, so wait and retry when told to slow down
  for (let attempt = 1; ; attempt++) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(body),
    });
    if (res.ok) return res.json();
    const detail = await res.text();
    if (res.status === 429 && attempt < 4) { await sleep(1000 * attempt); continue; }
    throw new Error(`Resend ${res.status}: ${detail.slice(0, 300)}`);
  }
}

// One email per recipient, so Resend logs each address's delivery separately
// and a bad address can't take the others down with it.
async function sendTo(to, email, payload, apiKey) {
  const body = {
    from: FROM,
    to: [to],
    subject: email.subject,
    html: email.html,
    text: email.text,
    ...(email.replyTo ? { reply_to: email.replyTo } : {}),
    tags: [{ name: 'form', value: String(payload.form_name || 'unknown').replace(/[^\w-]/g, '_') }],
  };
  const key = `${payload.id}-${to}`;

  if (!email.attachments.length) return post(body, key, apiKey);

  try {
    return await post({ ...body, attachments: email.attachments }, `${key}-a`, apiKey);
  } catch (err) {
    // Never lose the notification over a bad attachment: the file is still in Netlify
    console.error(`Attachment send failed for ${to}, retrying without it: ${err.message}`);
    return post(body, key, apiKey);
  }
}

export const handler = async (event) => {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('RESEND_API_KEY is not set: form notification NOT sent');
    return { statusCode: 500, body: 'Not configured' };
  }

  const { payload } = JSON.parse(event.body);
  if (SKIP.has(payload.form_name)) return { statusCode: 200, body: 'Skipped' };
  const rows = rowsFrom(payload);
  const email = buildEmail(payload, rows);

  const name = senderName(payload.data || {});
  const recipients = name.startsWith(TEST_MARKER) ? [GARY]
    : RECIPIENTS[payload.form_name] || FALLBACK;

  let failures = 0;
  for (const to of recipients) {
    try {
      const { id } = await sendTo(to, email, payload, apiKey);
      console.log(`${payload.form_name} #${payload.number}: accepted for ${to} (${id})`);
    } catch (err) {
      failures++;
      console.error(`${payload.form_name} #${payload.number}: FAILED for ${to}: ${err.message}`);
    }
    await sleep(600);
  }

  // Flag it for the "Worth a look" view on /forms. Best effort, after the
  // emails are out, so a slow or failed check never delays a notification.
  if (!name.startsWith(TEST_MARKER)) {
    try {
      connectLambda(event);
      const t = await triageSubmission(payload);
      if (t) console.log(`${payload.form_name} #${payload.number}: flagged ${t.verdict} (${t.reason})`);
    } catch (err) {
      console.error(`${payload.form_name} #${payload.number}: triage failed, /forms will retry: ${err.message}`);
    }
  }

  return { statusCode: failures ? 500 : 200, body: failures ? 'Some sends failed' : 'OK' };
};
