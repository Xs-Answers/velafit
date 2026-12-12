import json, re, collections, os
p = r"ai_workspace\orea_assets\PosterTemplates.json"
raw = open(p, encoding="utf-8").read()
raw2 = re.sub(r",(\s*[\]\}])", r"\1", raw)
data = json.loads(raw2)
print("templates:", len(data))
for t in data:
    print("  %s backgroundImageCount=%s pages=%d" % (t.get("templateId"), t.get("backgroundImageCount"), len(t.get("pages", []))))
t0 = data[0]
els = t0["pages"][0]["elements"]
print("\n--- template_001 page1 elements (%d) ---" % len(els))
for e in els[:8]:
    print(json.dumps(e, ensure_ascii=False)[:400])
types = collections.Counter()
for t in data:
    for pg in t.get("pages", []):
        for e in pg.get("elements", []):
            types[e.get("type") or e.get("elementType") or "?"] += 1
print("\nelement type counts:", dict(types))
keys = collections.Counter()
for t in data:
    for pg in t.get("pages", []):
        for e in pg.get("elements", []):
            for k in e.keys(): keys[k] += 1
print("element keys:", dict(keys))
print("\npage keys:", sorted({k for t in data for pg in t.get("pages", []) for k in pg.keys()}))
print("template keys:", sorted({k for t in data for k in t.keys()}))
