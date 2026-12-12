/* Newsletter signups from eugeneseaich.com and thefaroffland.com to Kit (kit.com), as a Cloudflare Pages Function.
   Same behavior as api/subscribe.js (the Vercel Function). Needs one environment variable in Cloudflare
   (Workers & Pages > seaich-books > Settings > Variables and Secrets), saved as a secret, never in this file:
     KIT_API_KEY   a Kit v4 API key (Kit > Settings > Developer).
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

const json = (status, body, extra) => new Response(JSON.stringify(body), {
  status, headers: Object.assign({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, extra || {})
});
const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, n);
const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch (e) { return ""; } };

function kitClient(key) {
  return async function kit(path, method, body) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    try {
      const r = await fetch(API + path, {
        method, signal: ctl.signal,
        headers: { "X-Kit-Api-Key": key || "", "Content-Type": "application/json", "Accept": "application/json" },
        body: body ? JSON.stringify(body) : undefined
      });
      let j = null; try { j = await r.json(); } catch (e) {}
      return { ok: r.ok, status: r.status, json: j };
    } finally { clearTimeout(t); }
  };
}

export async function onRequest({ request, env }) {
  const key = env.KIT_API_KEY;
  const kit = kitClient(key);
  if (request.method === "GET") {
    if (!key) return json(503, { ok: false, error: "not_configured" });
    const a = await kit("/account", "GET").catch(() => ({ ok: false, status: 0 }));
    return json(a.ok ? 200 : 502, { ok: a.ok });
  }
  if (request.method !== "POST") return json(405, { ok: false }, { Allow: "GET, POST" });

  const origin = hostOf(request.headers.get("origin") || request.headers.get("referer") || "");
  if (HOSTS.indexOf(origin) === -1) return json(403, { ok: false, error: "origin" });
  if (!key) return json(503, { ok: false, error: "not_configured" });

  let d = null;
  try { d = JSON.parse(await request.text()); } catch (e) { d = null; }
  if (!d || typeof d !== "object") return json(400, { ok: false, error: "bad_request" });
  if (d.form === "contact" || d.form === "course") return json(400, { ok: false, error: "not_a_signup" });
  if (d.website) return json(200, { ok: true }); /* honeypot: pretend success */

  const email = clean(d.email, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { ok: false, error: "invalid_email" });
  const first = clean(d.name, 60);

  const s = await kit("/subscribers", "POST", first ? { email_address: email, first_name: first } : { email_address: email }).catch(() => ({ ok: false, status: 0 }));
  if (!s.ok) {
    console.error("kit subscriber create failed", s.status);
    return json(s.status === 422 ? 400 : 502, { ok: false, error: s.status === 422 ? "invalid_email" : "upstream" });
  }

  const tag = async (name) => {
    const t = await kit("/tags", "POST", { name });
    const id = t.json && t.json.tag && t.json.tag.id;
    if (!id) return false;
    const r = await kit("/tags/" + id + "/subscribers", "POST", { email_address: email });
    return r.ok;
  };
  const books = [].concat(d.books || []).map((b) => clean(b, 40)).filter((b) => BOOKS[b]);
  const role = clean(d.role || d.interest, 40);
  const site = origin.replace(/^www\./, "");
  const names = ["Website signup", "Site: " + site].concat(books.map((b) => BOOKS[b]));
  if (ROLES.indexOf(role) > -1) names.push("Reader: " + role);
  if (d.form === "podcast" || /^\/podcast(\/|$)/.test(clean(d.source, 120))) names.push("Podcast listener");
  if (d.form === "cfm" || /^\/come-follow-me/.test(clean(d.source, 120))) names.push("Interest: Come Follow Me 2027");
  const results = await Promise.all(names.map((n) => tag(n).catch(() => false)));
  if (results.some((ok) => !ok)) console.error("kit tagging incomplete", names.filter((n, i) => !results[i]).join(", "));

  return json(200, { ok: true });
}
