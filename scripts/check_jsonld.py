"""Fail the build if any page's JSON-LD does not parse."""
import glob, json, re, sys
bad = 0
for f in glob.glob('**/*.html', recursive=True):
    html = open(f, encoding='utf-8').read()
    for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', html, re.S):
        try:
            json.loads(m.group(1))
        except Exception as e:
            bad += 1
            print(f"{f}: {e}")
print(f"JSON-LD errors: {bad}")
sys.exit(1 if bad else 0)
