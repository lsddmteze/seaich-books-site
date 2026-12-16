/* Contact, press and course-adoption messages from eugeneseaich.com and thefaroffland.com.
   Runs as a Vercel Function and, through functions/api/contact.js, as a Cloudflare Pages Function.
   Messages are never added to the newsletter. Two ways to deliver, the first one configured wins:
     MAILER          (Cloudflare) a service binding to the seaich-mailer Worker (workers/mailer), which sends
                     through Cloudflare Email Service to the verified CONTACT_TO address. No API key needed.
     RESEND_API_KEY  (Vercel or Cloudflare) a Resend API key (Resend > API Keys).
   Other settings, kept server-side so they never appear on the site:
     CONTACT_TO      the inbox that receives messages (on Cloudflare, set on the seaich-mailer Worker).
     CONTACT_FROM    optional sender, e.g. "Seaich Legacy Publications <contact@eugeneseaich.com>" once the
                     domain is verified in Resend. Until then the default onboarding@resend.dev sender is used,
                     which Resend only delivers to the email address the Resend account was created with.
   The visitor's address is set as Reply-To, so pressing Reply answers them directly.
   GET /api/contact?check=1 answers {"ok":true} when a delivery method is configured. */
const HOSTS = ["eugeneseaich.com", "www.eugeneseaich.com", "thefaroffland.com", "www.thefaroffland.com"];
const KINDS = { contact: "Contact", course: "Course / exam copy" };
const FIELDS = [["topic", "Topic"], ["book", "Book"], ["institution", "Institution"], ["course", "Course and term"],
  ["enrollment", "Expected enrollment"], ["format", "Format"]];

const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ").trim().slice(0, n);
const oneLine = (v, n) => clean(v, n).replace(/[\r\n]+/g, " ");
const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch (e) { return ""; } };
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* Light per-instance throttle: at most 5 messages per address per 10 minutes. */
const hits = new Map();
function throttled(ip) {
  const now = Date.now(), win = 10 * 60 * 1000;
  const list = (hits.get(ip) || []).filter((t) => now - t < win);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 5;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const mailer = process.env.MAILER && typeof process.env.MAILER.fetch === "function" ? process.env.MAILER : null;
  const configured = !!(mailer || (process.env.RESEND_API_KEY && process.env.CONTACT_TO));
  if (req.method === "GET") return res.status(configured ? 200 : 503).json({ ok: configured });
  if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return res.status(405).json({ ok: false }); }

  const origin = hostOf(req.headers.origin || req.headers.referer || "");
  if (HOSTS.indexOf(origin) === -1) return res.status(403).json({ ok: false, error: "origin" });
  if (!configured) return res.status(503).json({ ok: false, error: "not_configured" });

  let d = req.body || {};
  if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { d = {}; } }
  if (d.website) return res.status(200).json({ ok: true }); /* honeypot: pretend success */

  const kind = KINDS[d.form] ? d.form : "contact";
  const name = oneLine(d.name, 120);
  const email = oneLine(d.email, 254).toLowerCase();
  const message = clean(d.message, 5000);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ ok: false, error: "invalid" });
  if (kind === "contact" && !message) return res.status(400).json({ ok: false, error: "invalid" });

  const ip = oneLine((req.headers["x-forwarded-for"] || "").split(",")[0], 64) || "unknown";
  if (throttled(ip)) return res.status(429).json({ ok: false, error: "rate" });

  const site = origin.replace(/^www\./, "");
  const rows = [["Name", name], ["Email", email]]
    .concat(FIELDS.map(([k, label]) => [label, oneLine(d[k], 200)]).filter((r) => r[1]))
    .concat([["Site", site], ["Page", oneLine(d.source, 200)], ["First source", oneLine(d.first_source, 120)]].filter((r) => r[1]));
  const subjectBits = [KINDS[kind], oneLine(d.topic, 60), oneLine(d.book, 60)].filter(Boolean);
  const subject = "[" + site + "] " + subjectBits.join(" · ") + " — " + name;

  const text = rows.map((r) => r[0] + ": " + r[1]).join("\n") + (message ? "\n\n" + message : "") + "\n";
  const html = "<table style=\"font:14px/1.5 sans-serif;border-collapse:collapse\">" +
    rows.map((r) => "<tr><td style=\"padding:2px 12px 2px 0;color:#666\">" + esc(r[0]) + "</td><td>" + esc(r[1]) + "</td></tr>").join("") +
    "</table>" + (message ? "<p style=\"font:14px/1.6 sans-serif;white-space:pre-wrap\">" + esc(message) + "</p>" : "");

  if (mailer) {
    try {
      const r = await mailer.fetch("https://seaich-mailer/send", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ replyTo: email, subject, text, html })
      });
      if (!r.ok) { console.error("mailer send failed", r.status, await r.text().catch(() => "")); return res.status(502).json({ ok: false }); }
      return res.status(200).json({ ok: true });
    } catch (e) {
      console.error("mailer unavailable", e && e.message);
      return res.status(502).json({ ok: false });
    }
  }

  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: ctl.signal,
      headers: { "Authorization": "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.CONTACT_FROM || "Seaich Legacy Publications <onboarding@resend.dev>",
        to: process.env.CONTACT_TO.split(",").map((s) => s.trim()).filter(Boolean),
        reply_to: email, subject, text, html
      })
    });
    if (!r.ok) { console.error("resend send failed", r.status, await r.text().catch(() => "")); return res.status(502).json({ ok: false }); }
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error("resend unavailable", e && e.message);
    return res.status(502).json({ ok: false });
  } finally { clearTimeout(t); }
};
