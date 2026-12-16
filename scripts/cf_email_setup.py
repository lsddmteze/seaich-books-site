#!/usr/bin/env python3
"""Set up email for eugeneseaich.com on Cloudflare. Safe to run again: each step checks first.

  1. Enable Email Routing on the zone (Cloudflare adds its MX and SPF records).
  2. Add the CONTACT_TO inbox as a destination. Cloudflare emails it a verification link once.
  3. Route contact@, press@ and rights@ to that inbox.
  4. Onboard the domain for Email Sending, so the contact form can send from contact@.

Needs environment variables: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, CONTACT_TO.
Steps the token is not allowed to do are reported and skipped, never fatal.
"""
import json, os, sys, urllib.error, urllib.request

API = "https://api.cloudflare.com/client/v4"
DOMAIN = "eugeneseaich.com"
ALIASES = ["contact", "press", "rights"]
TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "")
ACCOUNT = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
INBOX = os.environ.get("CONTACT_TO", "").strip()


def call(method, path, body=None):
    req = urllib.request.Request(API + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            return json.load(e)
        except Exception:
            return {"success": False, "errors": [{"message": "HTTP %d" % e.code}]}


def step(name, resp):
    ok = resp.get("success")
    msg = "; ".join(e.get("message", "") for e in resp.get("errors") or [])
    print(("ok    " if ok else "SKIP  ") + name + ("" if ok else "  -> " + msg))
    return ok


def main():
    if not (TOKEN and ACCOUNT and INBOX):
        sys.exit("CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID and CONTACT_TO are required")
    z = call("GET", "/zones?name=" + DOMAIN)
    if not step("find zone " + DOMAIN, z) or not z["result"]:
        return
    zone = z["result"][0]["id"]

    r = call("GET", "/zones/%s/email/routing" % zone)
    if r.get("success") and r["result"].get("enabled"):
        print("ok    Email Routing already enabled")
    else:
        step("enable Email Routing", call("POST", "/zones/%s/email/routing/dns" % zone, {"name": DOMAIN}))

    addrs = call("GET", "/accounts/%s/email/routing/addresses?per_page=50" % ACCOUNT)
    have = {a["email"].lower(): a for a in addrs.get("result") or []}
    if INBOX.lower() in have:
        print("ok    destination inbox already added (verified: %s)" % bool(have[INBOX.lower()].get("verified")))
    else:
        if step("add destination inbox (Cloudflare emails it a verification link)",
                call("POST", "/accounts/%s/email/routing/addresses" % ACCOUNT, {"email": INBOX})):
            print("      ACTION: open the Cloudflare email in that inbox and click Verify.")

    rules = call("GET", "/zones/%s/email/routing/rules?per_page=50" % zone)
    taken = {m.get("value", "").lower() for rule in rules.get("result") or [] for m in rule.get("matchers") or []}
    for a in ALIASES:
        addr = "%s@%s" % (a, DOMAIN)
        if addr in taken:
            print("ok    rule for %s already exists" % addr)
            continue
        step("route %s to the inbox" % addr, call("POST", "/zones/%s/email/routing/rules" % zone, {
            "name": "Website: " + addr, "enabled": True,
            "matchers": [{"type": "literal", "field": "to", "value": addr}],
            "actions": [{"type": "forward", "value": [INBOX]}]}))

    subs = call("GET", "/zones/%s/email/sending/subdomains" % zone)
    names = {s.get("name") for s in subs.get("result") or []}
    if DOMAIN in names:
        print("ok    Email Sending already set up for " + DOMAIN)
    else:
        step("onboard %s for Email Sending" % DOMAIN,
             call("POST", "/zones/%s/email/sending/subdomains" % zone, {"name": DOMAIN}))


if __name__ == "__main__":
    main()
