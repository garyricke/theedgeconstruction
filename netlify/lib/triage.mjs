/* ===========================================================================
   Triage: reads each form submission and flags the ones worth a look.

   Claude reads the submission and labels it:
     priority - a real lead or a real candidate someone should answer soon
     normal   - real, but nothing urgent (or not enough to go on)
     spam     - sales pitches, scams, lookalike addresses, nonsense

   Reviewers teach it from /forms: on a flagged submission they tap
   "Yes, good flag" or "No, skip ones like this"; on any other one they can tap
   "Flag ones like this". Each vote is saved and the most recent votes are sent
   along as examples with every later submission, so it learns what Edge cares
   about without anyone editing a prompt.

   Storage: Netlify Blobs store "edge-triage", one key per submission, so two
   writes can never overwrite each other:
     t/<submissionId>  -> { verdict, reason, at, model }
     fb/<submissionId> -> { vote, verdict, reason, form, summary, at }

   Required env var: ANTHROPIC_API_KEY (secret). Without it nothing is flagged
   and the rest of /forms and the form emails work as before.
   =========================================================================== */

import Anthropic from '@anthropic-ai/sdk';
import { getStore } from '@netlify/blobs';

const MODEL = 'claude-opus-5-5';
const STORE = 'edge-triage';
const MAX_EXAMPLES = 40;
const MAX_FIELD = 1500;

// Netlify adds these to every submission; they're noise
const HIDDEN = new Set(['ip', 'user_agent', 'referrer', 'bot-field', 'form-name']);

export const VERDICTS = ['priority', 'normal', 'spam'];
export const VOTES = ['yes', 'no', 'flag'];

export const triageEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);

const store = () => getStore({ name: STORE, consistency: 'strong' });

const isFile = (v) => v && typeof v === 'object' && typeof v.url === 'string';

const FORM_LABEL = {
  'bid-request': 'Bid request (Contact page)',
  'job-application': 'Job application (Apply page)',
  'contact-popup': 'Contact message (site pop-up)',
};

// The submission as plain text, the form's own field order
export function summarize(formName, data, orderedFields) {
  const order = (orderedFields || []).map((f) => f.name);
  const names = [...new Set([...order, ...Object.keys(data || {})])].filter((n) => !HIDDEN.has(n));
  const lines = [`Form: ${FORM_LABEL[formName] || formName}`];
  for (const name of names) {
    const v = data[name];
    if (v == null || v === '') continue;
    if (isFile(v)) { lines.push(`${name}: [file attached: ${v.filename || 'file'}]`); continue; }
    const text = (Array.isArray(v) ? v.join(', ') : String(v)).replace(/\s+\n/g, '\n').trim();
    lines.push(`${name}: ${text.length > MAX_FIELD ? text.slice(0, MAX_FIELD) + ' …' : text}`);
  }
  return lines.join('\n');
}

const SYSTEM = `You screen website form submissions for The Edge Construction Co., a commercial interior contractor based in the Chicago suburbs (Illinois). Edge does metal stud framing, drywall, acoustical ceilings, doors and hardware, and commercial millwork for general contractors, developers and building owners, mostly in the Chicago area and the Midwest. The site has three forms: bid requests, job applications (field carpenters, foremen, tapers and similar trades), and a general contact pop-up.

Label each submission with one verdict:
- "priority": someone at Edge should look at this soon. A real project they could bid on, a general contractor or owner asking for pricing, a real job candidate with relevant trade experience (especially with a résumé, union or OSHA credentials, or foreman experience), or a real customer question.
- "normal": probably real but not urgent or not a fit: thin details, far outside the area, little relevant experience, a duplicate.
- "spam": not a genuine inquiry. Sales pitches (web design, SEO, estimating services, lead lists, financing), scams and phishing, email addresses that imitate a real company's domain (misspellings like "buildwlthbh.com" or "trladrc.com"), project descriptions that read like a template sent to many contractors, mismatched details (company name, email domain and location that don't fit together), or gibberish.

Judge the content, not the grammar: many real applicants write short or informal answers, in English or Spanish. Out-of-area alone does not make something spam.

The reason is one plain sentence, under 25 words, that a busy owner can read at a glance, such as "Local GC asking for metal framing pricing on an office build-out, starting January." Don't repeat the person's contact details.`;

const SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: VERDICTS },
    reason: { type: 'string' },
  },
  required: ['verdict', 'reason'],
  additionalProperties: false,
};

// Reviewer votes, newest first, as teaching examples
async function examplesText() {
  const s = store();
  const { blobs } = await s.list({ prefix: 'fb/' });
  const all = (await Promise.all(blobs.map((b) => s.get(b.key, { type: 'json' })))).filter(Boolean);
  all.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const picked = all.slice(0, MAX_EXAMPLES);
  if (!picked.length) return '';
  const label = { yes: 'WORTH A LOOK (reviewer confirmed the flag)', no: 'NOT WORTH FLAGGING (reviewer said skip ones like this)', flag: 'WORTH A LOOK (reviewer said this should have been flagged)' };
  // Oldest first in the prompt so the list only grows at the end between votes
  return picked.reverse().map((e, i) => `Example ${i + 1}: ${label[e.vote]}\n${e.summary}`).join('\n\n');
}

let client;

export async function classify(summary) {
  client ||= new Anthropic(); // reads ANTHROPIC_API_KEY
  const examples = await examplesText();

  const content = [];
  if (examples) {
    content.push({
      type: 'text',
      text: `Edge's reviewers have marked these past submissions. Follow their judgment for similar ones:\n\n${examples}`,
      cache_control: { type: 'ephemeral' }, // changes only when someone votes
    });
  }
  content.push({ type: 'text', text: `Screen this submission:\n\n${summary}` });

  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 1024,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default', // a declined request re-runs on Anthropic's recommended fallback model
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content }],
  });

  if (response.stop_reason === 'refusal') throw new Error('Claude declined to screen this submission');
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const out = JSON.parse(text);
  if (!VERDICTS.includes(out.verdict)) throw new Error(`Unexpected verdict: ${out.verdict}`);
  return { verdict: out.verdict, reason: String(out.reason || '').trim().slice(0, 300), model: response.model };
}

// Triage one submission (Netlify API shape or submission-created payload shape)
export async function triageSubmission(sub, { force = false } = {}) {
  if (!triageEnabled()) return null;
  const s = store();
  const key = `t/${sub.id}`;
  if (!force) {
    const existing = await s.get(key, { type: 'json' });
    if (existing) return existing;
  }
  const summary = summarize(sub.form_name, sub.data || {}, sub.ordered_human_fields);
  const result = await classify(summary);
  const record = { ...result, at: new Date().toISOString() };
  await s.setJSON(key, record);
  return record;
}

// Everything stored, keyed by submission id: { [id]: { verdict, reason, vote } }
export async function loadAll() {
  if (!triageEnabled()) return {};
  const s = store();
  const [t, fb] = await Promise.all([s.list({ prefix: 't/' }), s.list({ prefix: 'fb/' })]);
  const out = {};
  await Promise.all(t.blobs.map(async (b) => {
    const rec = await s.get(b.key, { type: 'json' });
    if (rec) out[b.key.slice(2)] = { verdict: rec.verdict, reason: rec.reason };
  }));
  await Promise.all(fb.blobs.map(async (b) => {
    const rec = await s.get(b.key, { type: 'json' });
    const id = b.key.slice(3);
    if (rec) out[id] = { ...(out[id] || {}), vote: rec.vote };
  }));
  return out;
}

export async function saveVote(sub, vote, triage) {
  if (!VOTES.includes(vote)) throw new Error('Unknown vote');
  const summary = summarize(sub.form_name, sub.data || {}, sub.ordered_human_fields);
  await store().setJSON(`fb/${sub.id}`, {
    vote,
    verdict: triage?.verdict || null,
    reason: triage?.reason || null,
    form: sub.form_name,
    summary,
    at: new Date().toISOString(),
  });
}

export async function clearVote(id) {
  await store().delete(`fb/${id}`);
}
