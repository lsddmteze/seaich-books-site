/* Newsletter signups from eugeneseaich.com and thefaroffland.com to Kit (kit.com), as a Vercel Function.
   Needs one environment variable in Vercel (Project > Settings > Environment Variables), never in this file:
     KIT_API_KEY   a Kit v4 API key (Kit > Settings > Developer).
   Each signup becomes an active Kit subscriber (first name kept) and is tagged with:
     "Website signup", the site it came from ("Site: eugeneseaich.com" or "Site: thefaroffland.com"),
     each book the reader ticked ("Book: Understanding Mormonism", ...) and their reader type ("Reader: ...").
   Contact, press and course forms are refused here: messages are never turned into subscriptions.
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

  const books = [].concat(d.books || []).map((b) => clean(b, 40)).filter((b) => BOOKS[b]);
  const role = clean(d.role || d.interest, 40);
  const site = origin.replace(/^www\./, "");
  const names = ["Website signup", "Site: " + site].concat(books.map((b) => BOOKS[b]));
  if (ROLES.indexOf(role) > -1) names.push("Reader: " + role);
  if (d.form === "podcast" || /^\/podcast(\/|$)/.test(clean(d.source, 120))) names.push("Podcast listener");
  if (d.form === "cfm" || /^\/come-follow-me/.test(clean(d.source, 120))) names.push("Interest: Come Follow Me 2027");
  const results = await Promise.all(names.map((n) => tag(n, email).catch(() => false)));
  if (results.some((ok) => !ok)) console.error("kit tagging incomplete", names.filter((n, i) => !results[i]).join(", "));

  return res.status(200).json({ ok: true });
};
