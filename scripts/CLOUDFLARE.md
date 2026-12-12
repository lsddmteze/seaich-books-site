# Free hosting on Cloudflare Pages

The site can be served by Cloudflare Pages (free plan, commercial use allowed) instead of Vercel.
Nothing in the site itself changes: vercel.json stays the one place for redirects and headers.

## Cloudflare Pages project settings
- Connect this GitHub repository (Workers & Pages > Create > Pages > Connect to Git).
- Project name: `seaich-books` (test address: https://seaich-books.pages.dev)
- Framework preset: None
- Build command: `python3 scripts/cf_build.py`
- Build output directory: `dist`
- Variables and Secrets: `KIT_API_KEY` as a secret (newsletter signups, see functions/api/subscribe.js)

## How it works
- `scripts/cf_build.py` copies the public files into `dist/`, writes `dist/_headers`
  and `dist/_routes.json`, and writes `functions/_rules.js` from vercel.json.
- `functions/_middleware.js` applies cleanUrls, trailingSlash, www to apex, every
  vercel.json redirect (host rules included) and every header rule.
- `functions/api/subscribe.js` is the Cloudflare version of `api/subscribe.js`.
- The `*.pages.dev` address answers with `X-Robots-Tag: noindex`, so only the real domains are indexed.

## Domains
eugeneseaich.com and thefaroffland.com stay registered where they are. To serve them from
Cloudflare, the domains are added to Cloudflare (free plan) and their nameservers changed at
the registrar; then both apex and www names are added as custom domains of the Pages project.
DNS records to recreate in Cloudflare: the Google Search Console TXT records, the Bing CNAME on
thefaroffland.com, and `shop.thefaroffland.com` CNAME `shops.myshopify.com`.
