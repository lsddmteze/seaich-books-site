#!/usr/bin/env python3
"""Tell Bing, Yandex, Seznam, Naver and other IndexNow engines which pages changed.

Usage:
  python3 scripts/indexnow.py page1.html dir/page2.html   # ping these pages
  python3 scripts/indexnow.py --all                       # ping every URL in both sitemaps
The key file (KEY.txt) sits at the site root and is served on both domains.
"""
import json, re, sys, urllib.request

KEY = "ee4fb4a3e41eb4bd5d31e5a26cdaed4aa2530a04"
FOL = "thefaroffland.com"
MAIN = "eugeneseaich.com"


def url_for(path):
    path = path.lstrip("./")
    if not path.endswith(".html") or path == "404.html":
        return None
    slug = path[:-5]
    if slug == "index":
        slug = ""
    elif slug.endswith("/index"):
        slug = slug[:-6]
    host = FOL if slug == "far-off-land" or slug.startswith(("far-off-land/", "resources")) else MAIN
    return f"https://{host}/{slug}"


def sitemap_urls():
    out = []
    for f in ("sitemap.xml", "sitemap-far-off-land.xml"):
        out += re.findall(r"<loc>(.*?)</loc>", open(f, encoding="utf-8").read())
    return out


def ping(urls):
    by_host = {}
    for u in urls:
        by_host.setdefault(u.split("/")[2], []).append(u)
    for host, lst in by_host.items():
        body = json.dumps({"host": host, "key": KEY,
                           "keyLocation": f"https://{host}/{KEY}.txt",
                           "urlList": lst[:10000]}).encode()
        req = urllib.request.Request("https://api.indexnow.org/indexnow", data=body,
                                     headers={"Content-Type": "application/json; charset=utf-8"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                print(host, len(lst), "URLs ->", r.status)
        except Exception as e:  # never fail the build over a ping
            print(host, "ping failed:", e)


if __name__ == "__main__":
    args = sys.argv[1:]
    urls = sitemap_urls() if args == ["--all"] else [u for u in map(url_for, args) if u]
    if urls:
        ping(sorted(set(urls)))
    else:
        print("No page URLs to ping.")
