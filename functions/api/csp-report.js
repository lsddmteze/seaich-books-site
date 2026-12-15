/* Receives Content-Security-Policy violation reports (the header from vercel.json is report-only,
   so nothing is blocked), as a Cloudflare Pages Function. Same behavior as api/csp-report.js:
   each report is written to the logs as one "csp-violation" line (Cloudflare > Workers & Pages >
   seaich-books > Functions > Real-time logs). */
export async function onRequest({ request }) {
  const h = { "Cache-Control": "no-store" };
  if (request.method !== "POST") return new Response(null, { status: 405, headers: Object.assign({ Allow: "POST" }, h) });
  let body;
  try { body = JSON.parse((await request.text()).slice(0, 20000)); } catch (e) { return new Response(null, { status: 204, headers: h }); }
  if (!body || typeof body !== "object") return new Response(null, { status: 204, headers: h });
  const list = Array.isArray(body) ? body.map((x) => x && x.body).filter(Boolean) : [body["csp-report"] || body];
  list.slice(0, 10).forEach((r) => {
    const g = (a, b) => String(r[a] || r[b] || "").slice(0, 300);
    console.warn("csp-violation", JSON.stringify({
      directive: g("effective-directive", "effectiveDirective") || g("violated-directive", "violatedDirective"),
      blocked: g("blocked-uri", "blockedURL"), page: g("document-uri", "documentURL"),
      source: g("source-file", "sourceFile"), line: r["line-number"] || r.lineNumber || ""
    }));
  });
  return new Response(null, { status: 204, headers: h });
}
