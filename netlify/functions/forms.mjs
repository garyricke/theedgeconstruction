/* ===========================================================================
   Netlify Function: forms
   Staff view of every website form submission (/forms). Same approach as
   Unified Wire's /forms page.

   Reads Netlify Forms through the Netlify API, so there is nothing to keep in
   sync by hand. The password is checked HERE, on the server: applicant names,
   phone numbers and resumes never reach the browser until it passes. (The
   gate in js/password-gate.js on other internal pages is checked in the
   browser and sits in public JS, which is fine for drafts but not for
   personal data.)

   The one admin sign-in (netlify/lib/admin-auth.mjs) opens this page too.

   Required env vars (Netlify -> Site configuration -> Environment variables):
     FORMS_PASSWORD    - password staff type to view submissions
     NETLIFY_API_TOKEN - personal access token that can read this site's forms
                         (Netlify -> User settings -> Applications -> New access
                         token; mark both vars "secret")

   Flagging (netlify/lib/triage.mjs) adds a "Worth a look" view and needs
   ANTHROPIC_API_KEY; without it these actions report triage: false.

   POST JSON body:
     { password }          -> { ok, triage, flagged: { count, unreviewed, spam },
                                pending, forms: [{ id, name, count, lastAt }] }
     { password, action: 'flagged' }  -> { ok, items: [{ form, fields, submission }] }
     { password, action: 'triage' }   -> reads up to a few unread submissions;
                                         { ok, done, remaining }
     { password, action: 'vote', formId, id, vote: 'yes'|'no'|'flag'|'clear' }
     { password, formId }  -> { ok, form: { id, name, count },
                                fields: [{ name, title }],
                                submissions: [{ id, number, createdAt,
                                                values: { name: string },
                                                files:  { name: { url, filename } } }] }
   =========================================================================== */

import { signedIn } from '../lib/admin-auth.mjs';
import { triageEnabled, triageSubmission, loadAll, saveVote, clearVote } from '../lib/triage.mjs';

const SITE_ID = '07fd9d68-8aca-4b0e-8130-632177bf056e'; // theedgeconstruction

// How many unread submissions one 'triage' call reads, in parallel. Keeps each
// call well inside Netlify's function time limit; the page calls again.
const TRIAGE_BATCH = 5;
const API = 'https://api.netlify.com/api/v1';

// Netlify adds these to every submission; they're noise for staff
const HIDDEN = new Set(['ip', 'user_agent', 'referrer', 'bot-field', 'form-name']);

// Labels that read badly as column headings, keyed by field name
const TITLE_OVERRIDES = { resume: 'Resume' };

function json(status, obj) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

// Length-independent comparison so a wrong password can't be narrowed by timing
function pwMatches(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string') return false;
  given = given.trim();
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

async function api(path, token) {
  const res = await fetch(API + path, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Netlify API ${res.status} on ${path}`);
  return res.json();
}

// All verified (non-spam) submissions for one form, following pagination
async function allSubmissions(formId, token) {
  const out = [];
  for (let page = 1; page <= 50; page++) {
    const batch = await api(`/forms/${formId}/submissions?per_page=100&page=${page}`, token);
    out.push(...batch);
    if (batch.length < 100) break;
  }
  return out;
}

const isFile = (v) => v && typeof v === 'object' && typeof v.url === 'string';

// Fields in the form's own order (union across submissions so fields added
// later still appear) and every submission, newest first, with its flag.
function shapeForm(subs, known) {
  const fields = [];
  const seen = new Set();
  for (const s of subs) {
    for (const f of s.ordered_human_fields || []) {
      if (HIDDEN.has(f.name) || seen.has(f.name)) continue;
      seen.add(f.name);
      fields.push({ name: f.name, title: cleanTitle(f.name, f.title) });
    }
  }

  const submissions = subs.map((s) => {
    const d = s.data || {};
    const values = {};
    const files = {};
    for (const { name } of fields) {
      const v = d[name];
      if (isFile(v)) {
        files[name] = { url: v.url, filename: v.filename || 'file' };
        values[name] = v.url;
      } else if (v == null) {
        values[name] = '';
      } else {
        values[name] = Array.isArray(v) ? v.join(', ') : String(v);
      }
    }
    return { id: s.id, number: s.number, createdAt: s.created_at, values, files, triage: known[s.id] || null };
  });
  submissions.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return { fields, submissions };
}

function cleanTitle(name, title) {
  if (TITLE_OVERRIDES[name]) return TITLE_OVERRIDES[name];
  return String(title || name).replace(/\s+/g, ' ').trim();
}

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });

  const expected = process.env.FORMS_PASSWORD;
  const token = process.env.NETLIFY_API_TOKEN;
  if (!expected || !token) {
    return json(500, { error: 'Not set up yet: FORMS_PASSWORD or NETLIFY_API_TOKEN is missing in Netlify.' });
  }

  let body;
  try { body = await req.json(); }
  catch { return json(400, { error: 'Invalid request.' }); }

  // The admin sign-in opens this page; FORMS_PASSWORD still works for anyone who has only that
  if (!signedIn(req) && !pwMatches(body.password, expected)) {
    return json(401, { error: 'Incorrect password.' });
  }

  try {
    const forms = await api(`/sites/${SITE_ID}/forms`, token);

    // ── Vote on a flag: teaches the triage what to flag next time
    if (body.action === 'vote') {
      if (!triageEnabled()) return json(400, { error: 'Flagging is not set up yet.' });
      const subs = await allSubmissions(body.formId, token);
      const sub = subs.find((x) => x.id === body.id);
      if (!sub) return json(404, { error: 'That submission no longer exists.' });
      if (body.vote === 'clear') await clearVote(sub.id);
      else await saveVote(sub, body.vote, (await loadAll())[sub.id]);
      return json(200, { ok: true });
    }

    // ── Read a few unread submissions (the page keeps calling until done)
    if (body.action === 'triage') {
      if (!triageEnabled()) return json(200, { ok: true, done: 0, remaining: 0 });
      const known = await loadAll();
      const unread = [];
      for (const f of forms) {
        if (!f.submission_count) continue;
        for (const s of await allSubmissions(f.id, token)) if (!known[s.id]?.verdict) unread.push(s);
      }
      unread.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      const batch = unread.slice(0, TRIAGE_BATCH);
      const results = await Promise.allSettled(batch.map((s) => triageSubmission(s)));
      results.forEach((r, i) => { if (r.status === 'rejected') console.error(`triage ${batch[i].id}: ${r.reason?.message}`); });
      const done = results.filter((r) => r.status === 'fulfilled').length;
      if (batch.length && !done) return json(502, { error: "Couldn't read submissions right now. Try again in a minute." });
      return json(200, { ok: true, done, remaining: unread.length - done });
    }

    // ── Worth a look: every flagged submission across all forms, newest first
    if (body.action === 'flagged') {
      const known = await loadAll();
      const items = [];
      for (const f of forms) {
        if (!f.submission_count) continue;
        const subs = await allSubmissions(f.id, token);
        const shaped = shapeForm(subs, known);
        for (const s of shaped.submissions) {
          if (s.triage?.verdict === 'priority' || s.triage?.vote === 'flag') {
            items.push({ form: { id: f.id, name: f.name }, fields: shaped.fields, submission: s });
          }
        }
      }
      items.sort((a, b) => String(b.submission.createdAt).localeCompare(String(a.submission.createdAt)));
      return json(200, { ok: true, items, checkedAt: new Date().toISOString() });
    }

    // ── Overview: every form, its count, and when it was last used
    if (!body.formId) {
      const list = await Promise.all(forms.map(async (f) => {
        let lastAt = null;
        if (f.submission_count > 0) {
          const latest = await api(`/forms/${f.id}/submissions?per_page=1`, token);
          lastAt = latest[0] ? latest[0].created_at : null;
        }
        return { id: f.id, name: f.name, count: f.submission_count || 0, lastAt };
      }));
      const total = list.reduce((n, f) => n + f.count, 0);
      let flagged = null;
      let pending = 0;
      if (triageEnabled()) {
        const known = Object.values(await loadAll());
        const isFlag = (t) => t.verdict === 'priority' || t.vote === 'flag';
        flagged = {
          count: known.filter(isFlag).length,
          unreviewed: known.filter((t) => isFlag(t) && !t.vote).length,
          spam: known.filter((t) => t.verdict === 'spam' && t.vote !== 'flag').length,
        };
        pending = Math.max(0, total - known.filter((t) => t.verdict).length);
      }
      return json(200, { ok: true, triage: triageEnabled(), flagged, pending, forms: list, checkedAt: new Date().toISOString() });
    }

    // ── One form: its fields and every submission, newest first
    const form = forms.find((f) => f.id === body.formId);
    if (!form) return json(404, { error: 'That form no longer exists.' });

    const subs = await allSubmissions(form.id, token);
    const { fields, submissions } = shapeForm(subs, await loadAll());

    return json(200, {
      ok: true,
      form: { id: form.id, name: form.name, count: form.submission_count || submissions.length },
      fields,
      submissions,
      triage: triageEnabled(),
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error(err.message);
    return json(502, { error: "Couldn't read submissions from Netlify. Try again in a minute." });
  }
};
