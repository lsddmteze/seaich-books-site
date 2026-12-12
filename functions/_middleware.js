// Cloudflare Pages middleware: applies the routing that vercel.json gave on Vercel.
// Rules come from functions/_rules.js, which scripts/cf_build.py writes from vercel.json at build time.
//  - www.* -> apex (308), like the Vercel domain settings
//  - trailingSlash: false and cleanUrls: true redirects (308)
//  - every vercel.json redirect, in order, first match wins, host conditions included
//    (one site serves both eugeneseaich.com and thefaroffland.com)
//  - every vercel.json header rule, later rules overriding earlier ones
//  - the free *.pages.dev test address is kept out of search results
import RULES from "./_rules.js";

const APEXES = ["eugeneseaich.com", "thefaroffland.com"];
const ESC = /[.*+?^${}()|[\]\\\/]/g;

function readGroup(s, i) {
  // s[i] === "(" ; returns [inner, indexAfterClose]
  let depth = 0, j = i;
  for (; j < s.length; j++) {
    const c = s[j];
    if (c === "\\") { j++; continue; }
    if (c === "(") depth++;
    else if (c === ")") { depth--; if (depth === 0) break; }
  }
  return [s.slice(i + 1, j), j + 1];
}

// Vercel source pattern (path-to-regexp style) -> RegExp with named groups
function compile(source) {
  let out = "", i = 0, names = [];
  while (i < source.length) {
    const c = source[i];
    if (c === ":") {
      let j = i + 1;
      while (j < source.length && /[A-Za-z0-9_]/.test(source[j])) j++;
      const name = source.slice(i + 1, j);
      let re = null;
      if (source[j] === "(") { const g = readGroup(source, j); re = g[0]; j = g[1]; }
      let mod = "";
      if ("*+?".includes(source[j] || "")) { mod = source[j]; j++; }
      names.push(name);
      const seg = re || "[^/]+";
      if (mod === "*" || mod === "?") {
        const body = mod === "*" && !re ? seg + "(?:/" + seg + ")*" : seg;
        if (out.endsWith("\\/")) { out = out.slice(0, -2); out += "(?:/(?<" + name + ">" + body + "))?"; }
        else out += "(?<" + name + ">" + body + ")?";
      } else if (mod === "+") {
        out += "(?<" + name + ">" + (re ? seg : seg + "(?:/" + seg + ")*") + ")";
      } else {
        out += "(?<" + name + ">" + seg + ")";
      }
      i = j;
    } else if (c === "(") {
      const g = readGroup(source, i);
      out += "(" + g[0] + ")";
      i = g[1];
    } else {
      out += c.replace(ESC, "\\$&");
      i++;
    }
  }
  return new RegExp("^" + out + "/?$", "i");
}

const REDIRECTS = RULES.redirects.map((r) => ({
  re: compile(r.source),
  dest: r.destination,
  status: r.statusCode || (r.permanent ? 308 : 307),
  hosts: (r.has || []).filter((h) => h.type === "host").map((h) => new RegExp("^(?:" + h.value + ")$", "i")),
}));
const HEADERS = RULES.headers.map((h) => ({ re: compile(h.source), headers: h.headers }));

function fill(dest, groups) {
  return dest.replace(/:([A-Za-z0-9_]+)[*+?]?/g, (m, n) => (groups && n in groups ? (groups[n] || "") : m));
}

function redirect(url, location, status) {
  const target = new URL(location, url);
  if (!target.search && url.search && !location.includes("?")) target.search = url.search;
  return new Response(null, { status, headers: { Location: target.toString(), "Cache-Control": "public, max-age=0, must-revalidate" } });
}

export async function onRequest(context) {
  const { request, next } = context;
  const url = new URL(request.url);
  const host = (request.headers.get("host") || url.hostname).split(":")[0].toLowerCase();
  let path = url.pathname;

  // www -> apex
  if (host.startsWith("www.") && APEXES.includes(host.slice(4))) {
    return redirect(url, "https://" + host.slice(4) + path + url.search, 308);
  }

  // trailingSlash: false
  if (RULES.trailingSlash === false && path.length > 1 && path.endsWith("/")) {
    return redirect(url, path.replace(/\/+$/, "") || "/", 308);
  }
  // cleanUrls: /page.html -> /page, /dir/index -> /dir
  if (RULES.cleanUrls && /\.html$/i.test(path)) {
    let p = path.replace(/\.html$/i, "");
    if (/(^|\/)index$/i.test(p)) p = p.replace(/\/?index$/i, "") || "/";
    return redirect(url, p, 308);
  }

  for (const r of REDIRECTS) {
    if (r.hosts.length && !r.hosts.some((h) => h.test(host))) continue;
    const m = path.match(r.re);
    if (!m) continue;
    return redirect(url, fill(r.dest, m.groups), r.status);
  }

  const res = await next();
  const out = new Response(res.body, res);
  for (const h of HEADERS) {
    if (h.re.test(path)) for (const kv of h.headers) out.headers.set(kv.key, kv.value);
  }
  if (host.endsWith(".pages.dev") || host === "localhost" || host === "127.0.0.1") {
    out.headers.set("X-Robots-Tag", "noindex");
  }
  return out;
}
