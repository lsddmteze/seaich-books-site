# Free hosting on Cloudflare Pages

The site can be served by Cloudflare Pages (free plan, commercial use allowed) instead of Vercel.
Nothing in the site itself changes: vercel.json stays the one place for redirects and headers.

## Cloudflare Pages project settings
- Connect this GitHub repository (Workers & Pages > Create > Pages > Connect to Git).
- Project name: `seaich-books` (test address: https://seaich-books.pages.dev)
- Framework preset: None
- Build command: `python3 scripts/cf_build.py`
- Build output directory: `dist`
- Variables and Secrets: `KIT_API_KEY` as a secret (newsletter signups, see functions/api/subscribe.js).
  Create a new v4 key in Kit (Settings > Developer): the Vercel value is hidden and cannot be copied.
- `wrangler.toml` declares the `MAILER` service binding to the `seaich-mailer` Worker (contact form).

## How it works
- `scripts/cf_build.py` copies the public files into `dist/`, writes `dist/_headers`
  and `dist/_routes.json`, and writes `functions/_rules.js` from vercel.json.
- `functions/_middleware.js` applies cleanUrls, trailingSlash, www to apex, every
  vercel.json redirect (host rules included) and every header rule.
- `functions/api/subscribe.js` is the Cloudflare version of `api/subscribe.js`.
- `functions/api/contact.js` runs `api/contact.js` (contact, press and course forms) through
  `functions/_lib/adapter.js`; on Cloudflare it delivers through the `MAILER` binding.
- The `*.pages.dev` address answers with `X-Robots-Tag: noindex`, so only the real domains are indexed.

## Contact form email (free, no API key)
Cloudflare Pages Functions cannot send email themselves, so a tiny Worker does it:
`workers/mailer` (`seaich-mailer`), reachable only through the Pages project's `MAILER` binding.

1. In Cloudflare, open eugeneseaich.com > **Email** > **Email Routing**: enable it, add the
   destination inbox and click the verification link Cloudflare emails to it.
2. Add a routing rule `contact@eugeneseaich.com` -> that inbox (a free, public contact address).
3. **Email Sending**: onboard eugeneseaich.com and accept the SPF/DKIM records it adds, so the
   form can send from `contact@eugeneseaich.com`.
4. **Workers & Pages > Create > Import a repository**: this repository, root directory
   `workers/mailer`. Then on that Worker, **Settings > Variables and Secrets**: `CONTACT_TO` =
   the verified inbox. The address stays out of the repository and the site.
5. Test on the preview address: `/api/contact` answers `{"ok":true}` once the binding is live.
   The free plan sends only to verified destinations, which is all a contact form needs.

## Domains
All three domains (eugeneseaich.com, thefaroffland.com, knowmyrights.app) already use Cloudflare
nameservers (`mckinley` and `seamus.ns.cloudflare.com`) as of Dec 15 2026, and their traffic already
passes through Cloudflare's proxy on its way to Vercel. So no nameserver change is needed: in the Pages
project, **Custom domains**, add `eugeneseaich.com`, `www.eugeneseaich.com`, `thefaroffland.com` and
`www.thefaroffland.com`; Cloudflare replaces the records that point at Vercel. Keep the Google Search
Console TXT records, the Bing CNAME on thefaroffland.com, and `shop.thefaroffland.com` CNAME
`shops.myshopify.com`. Then merge this branch into `main`; Pages builds production from `main`.

## Retiring Vercel (after a week without problems)
1. Remove the domains from the Vercel `seaich-books` project, then delete the project.
2. Downgrade the Vercel team from Pro to Hobby, which ends the $20/month charge.
3. Do not close the Vercel account: the three domains are registered there and renew there. Each can
   move to Cloudflare Registrar (at-cost renewals) once it is more than 60 days past purchase.

## Automatic setup and deploys (GitHub Actions)
`.github/workflows/cloudflare.yml` does all of the above except the domain switch, once two repository
secrets exist (Settings > Secrets and variables > Actions):

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token (My Profile > API Tokens > Create Custom Token) with
  Account: Cloudflare Pages Edit, Workers Scripts Edit, Email Routing Addresses Edit, Email Sending Edit;
  Zone: Zone Read, DNS Edit, Zone Settings Edit, Email Routing Rules Edit (All zones).
- `CONTACT_TO`: the inbox for contact-form messages.
- `KIT_API_KEY` (optional): copied to the Pages project for newsletter signups.

Then Actions > "Deploy to Cloudflare" > Run workflow. It sets up email (`scripts/cf_email_setup.py`),
deploys the mail Worker, builds the site and deploys it to the `seaich-books` Pages project, and prints
the preview address. After that it redeploys on every push to `main`. Custom domains stay manual.
