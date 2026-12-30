/* Newsletter signups from eugeneseaich.com and thefaroffland.com to Kit (kit.com), as a Vercel Function.
   Needs one environment variable in Vercel (Project > Settings > Environment Variables), never in this file:
     KIT_API_KEY   a Kit v4 API key (Kit > Settings > Developer).
   Each signup becomes an active Kit subscriber (first name kept) and is tagged with:
     "Website signup", the site it came from ("Site: eugeneseaich.com" or "Site: thefaroffland.com"),
     each book the reader ticked ("Book: Understanding Mormonism", ...) and their reader type ("Reader: ...").
   Contact, press and course forms are refused here: messages are never turned into subscriptions.
   Attribution (first touch, latest touch, signup page, consent time) is saved in Kit custom fields,
   which this function creates on first use. First-touch fields are written only for new subscribers,
   so a returning reader keeps the source that first brought them; latest-touch fields are refreshed.
   GET /api/subscribe?check=1 answers {"ok":true} when the Kit key works, without returning any account data. */
const API = "https://api.kit.com/v4";
const HOSTS = ["eugeneseaich.com", "www.eugeneseaich.com", "thefaroffland.com", "www.thefaroffland.com"];
const BOOKS = {
  "understanding-mormonism": "Book: Understanding Mormonism",
  "ancient-texts": "Book: Ancient Texts and Mormonism",
  "dead-sea-scrolls": "Book: Dead Sea Scrolls and Nag Hammadi",
  "the-great-mystery": "Book: The Great Mystery",
  "far-off-land": "Book: The Far-Off Land"
};
const ROLES = ["Reader", "Researcher or student", "Clinician or therapist", "Teacher or librarian", "Educator or librarian", "Book club or study group", "Journalist or podcaster"];

async function kit(path, method, body) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(API + path, {
      method, signal: ctl.signal,
      headers: { "X-Kit-Api-Key": process.env.KIT_API_KEY || "", "Content-Type": "application/json", "Accept": "application/json" },
      body: body ? JSON.stringify(body) : undefined
    });
    let json = null; try { json = await r.json(); } catch (e) {}
    return { ok: r.ok, status: r.status, json };
  } finally { clearTimeout(t); }
}

const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, n);
const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch (e) { return ""; } };

/* Kit custom fields for attribution: label -> value taken from the form payload */
const FIRST = { "First source": "first_source", "First medium": "first_medium", "First campaign": "first_campaign",
  "First landing page": "first_landing", "First referrer": "first_referrer", "First visit date": "first_date" };
const LATEST = { "Latest source": "last_source", "Latest medium": "last_medium", "Latest campaign": "last_campaign",
  "Latest content": "last_content", "Signup page": "source", "Pages viewed at signup": "pages_viewed" };
const LABELS = Object.keys(FIRST).concat(Object.keys(LATEST), ["Signup date", "Consent"]);
let fieldsReady = null;
function ensureFields() {
  if (!fieldsReady) fieldsReady = (async () => {
    const have = new Set();
    let after = "";
    for (let i = 0; i < 5; i++) {
      const r = await kit("/custom_fields?per_page=100" + (after ? "&after=" + encodeURIComponent(after) : ""), "GET");
      if (!r.ok) throw new Error("custom_fields " + r.status);
      (r.json.custom_fields || []).forEach((f) => have.add(f.label));
      const pg = r.json.pagination || {};
      if (!pg.has_next_page) break; after = pg.end_cursor;
    }
    const missing = LABELS.filter((l) => !have.has(l));
    await Promise.all(missing.map((l) => kit("/custom_fields", "POST", { label: l })));
    return true;
  })().catch((e) => { fieldsReady = null; throw e; });
  return fieldsReady;
}
function pick(map, d) {
  const out = {};
  for (const label in map) { const v = clean(d[map[label]], 255); if (v) out[label] = v; }
  return out;
}

async function tag(name, email) {
  const t = await kit("/tags", "POST", { name });
  const id = t.json && t.json.tag && t.json.tag.id;
  if (!id) return false;
  const r = await kit("/tags/" + id + "/subscribers", "POST", { email_address: email });
  return r.ok;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") {
    if (!process.env.KIT_API_KEY) return res.status(503).json({ ok: false, error: "not_configured" });
    const a = await kit("/account", "GET").catch(() => ({ ok: false, status: 0 }));
    return res.status(a.ok ? 200 : 502).json({ ok: a.ok });
  }
  if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return res.status(405).json({ ok: false }); }

  const origin = hostOf(req.headers.origin || req.headers.referer || "");
  if (HOSTS.indexOf(origin) === -1) return res.status(403).json({ ok: false, error: "origin" });
  if (!process.env.KIT_API_KEY) return res.status(503).json({ ok: false, error: "not_configured" });

  let d = req.body;
  if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { d = null; } }
  if (!d || typeof d !== "object") return res.status(400).json({ ok: false, error: "bad_request" });
  if (d.form === "contact" || d.form === "course") return res.status(400).json({ ok: false, error: "not_a_signup" });
  if (d.website) return res.status(200).json({ ok: true }); /* honeypot: pretend success */

  const email = clean(d.email, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false, error: "invalid_email" });
  const first = clean(d.name, 60);

  const s = await kit("/subscribers", "POST", first ? { email_address: email, first_name: first } : { email_address: email }).catch(() => ({ ok: false, status: 0 }));
  if (!s.ok) {
    console.error("kit subscriber create failed", s.status);
    return res.status(s.status === 422 ? 400 : 502).json({ ok: false, error: s.status === 422 ? "invalid_email" : "upstream" });
  }

  /* Attribution fields: never block the signup on them */
  const isNew = s.status === 201;
  const now = new Date().toISOString();
  const fields = Object.assign(isNew ? pick(FIRST, d) : {}, pick(LATEST, d),
    { "Signup date": now.slice(0, 10), "Consent": now + " via " + (clean(d.form, 20) || "form") + " on " + (origin.replace(/^www\./, "") + clean(d.source, 120)) });
  const fieldWrite = ensureFields()
    .then(() => kit("/subscribers", "POST", Object.assign({ email_address: email, fields }, first ? { first_name: first } : {})))
    .then((r) => { if (!r.ok) console.error("kit fields write failed", r.status); })
    .catch((e) => console.error("kit fields unavailable", e && e.message));

  const books = [].concat(d.books || []).map((b) => clean(b, 40)).filter((b) => BOOKS[b]);
  const role = clean(d.role || d.interest, 40);
  const site = origin.replace(/^www\./, "");
  const names = ["Website signup", "Site: " + site].concat(books.map((b) => BOOKS[b]));
  if (ROLES.indexOf(role) > -1) names.push("Reader: " + role);
  if (d.form === "podcast" || /^\/podcast(\/|$)/.test(clean(d.source, 120))) names.push("Podcast listener");
  if (d.form === "questions") names.push("Interest: Research questions");
  if (d.form === "chapter1") names.push("Interest: Chapter 1 reader");
  if (d.form === "companion") names.push("Interest: Reader companion");
  if (d.form === "readers") names.push("Interest: Early readers");
  if (d.form === "cfm" || d.form === "chapter1" || /^\/come-follow-me/.test(clean(d.source, 120))) names.push("Interest: Come Follow Me 2027");
  const [results] = await Promise.all([Promise.all(names.map((n) => tag(n, email).catch(() => false))), fieldWrite]);
  if (results.some((ok) => !ok)) console.error("kit tagging incomplete", names.filter((n, i) => !results[i]).join(", "));

  return res.status(200).json({ ok: true });
};
