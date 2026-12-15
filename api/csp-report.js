/* Receives Content-Security-Policy violation reports (the header in vercel.json is report-only,
   so nothing is blocked). Each report is written to the Vercel runtime logs as one "csp-violation" line;
   read them in Vercel > Project > Logs, search "csp-violation", before switching the policy to enforce. */
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).end(); }
  let body = req.body;
  if (!body || typeof body !== "object") {
    let raw = typeof body === "string" ? body : "";
    if (!raw) { for await (const c of req) { raw += c; if (raw.length > 20000) break; } }
    try { body = JSON.parse(raw); } catch (e) { return res.status(204).end(); }
  }
  const list = Array.isArray(body) ? body.map((x) => x && x.body).filter(Boolean) : [body["csp-report"] || body];
  list.slice(0, 10).forEach((r) => {
    const g = (a, b) => String(r[a] || r[b] || "").slice(0, 300);
    console.warn("csp-violation", JSON.stringify({
      directive: g("effective-directive", "effectiveDirective") || g("violated-directive", "violatedDirective"),
      blocked: g("blocked-uri", "blockedURL"), page: g("document-uri", "documentURL"),
      source: g("source-file", "sourceFile"), line: r["line-number"] || r.lineNumber || ""
    }));
  });
  return res.status(204).end();
};
