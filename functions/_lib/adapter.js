/* Runs the site's Node-style handlers in api/ (written for Vercel: handler(req, res)) on Cloudflare Pages Functions.
   One copy of each handler serves both hosts. Environment variables come from Cloudflare
   (Pages project > Settings > Variables and Secrets) and are exposed to the handler as process.env. */
export function adapt(handler) {
  return async ({ request, env }) => {
    globalThis.process = globalThis.process || {};
    globalThis.process.env = Object.assign({}, globalThis.process.env || {}, env);

    const headers = {};
    request.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
    if (!headers["x-forwarded-for"] && headers["cf-connecting-ip"]) headers["x-forwarded-for"] = headers["cf-connecting-ip"];

    let body;
    if (request.method !== "GET" && request.method !== "HEAD") {
      const text = (await request.text()).slice(0, 100000);
      try { body = JSON.parse(text); } catch (e) { body = text; }
    }
    const url = new URL(request.url);
    const req = { method: request.method, headers, body, url: url.pathname + url.search,
      query: Object.fromEntries(url.searchParams) };

    let status = 200, payload = null;
    const out = new Headers();
    const res = {
      setHeader(k, v) { out.set(k, String(v)); return res; },
      status(c) { status = c; return res; },
      json(o) { out.set("Content-Type", "application/json; charset=utf-8"); payload = JSON.stringify(o); return res; },
      send(s) { payload = s; return res; },
      end(s) { if (s != null) payload = s; return res; }
    };
    await handler(req, res);
    return new Response(status === 204 ? null : payload, { status, headers: out });
  };
}
