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

   Required env vars (Netlify -> Site configuration -> Environment variables):
     FORMS_PASSWORD    - password staff type to view submissions
     NETLIFY_API_TOKEN - personal access token that can read this site's forms
                         (Netlify -> User settings -> Applications -> New access
                         token; mark both vars "secret")

   POST JSON body:
     { password }          -> { ok, forms: [{ id, name, count, lastAt }] }
     { password, formId }  -> { ok, form: { id, name, count },
                                fields: [{ name, title }],
                                submissions: [{ id, number, createdAt,
                                                values: { name: string },
                                                files:  { name: { url, filename } } }] }
   =========================================================================== */

const SITE_ID = '07fd9d68-8aca-4b0e-8130-632177bf056e'; // theedgeconstruction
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

  if (!pwMatches(body.password, expected)) {
    return json(401, { error: 'Incorrect password.' });
  }

  try {
    const forms = await api(`/sites/${SITE_ID}/forms`, token);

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
      return json(200, { ok: true, forms: list, checkedAt: new Date().toISOString() });
    }

    // ── One form: its fields and every submission, newest first
    const form = forms.find((f) => f.id === body.formId);
    if (!form) return json(404, { error: 'That form no longer exists.' });

    const subs = await allSubmissions(form.id, token);

    // Column order: the form's own field order, as Netlify records it per
    // submission. Union across submissions so fields added later still appear.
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
      return { id: s.id, number: s.number, createdAt: s.created_at, values, files };
    });
    submissions.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

    return json(200, {
      ok: true,
      form: { id: form.id, name: form.name, count: form.submission_count || submissions.length },
      fields,
      submissions,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error(err.message);
    return json(502, { error: "Couldn't read submissions from Netlify. Try again in a minute." });
  }
};
