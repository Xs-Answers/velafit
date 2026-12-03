import json, collections, re, os
B = r"ai_workspace\orea_assets\strings_json"
nosh = json.load(open(os.path.join(B, "nosh_zh-Hans.json"), encoding="utf-8"))
orea = json.load(open(os.path.join(B, "orea_zh-Hans.json"), encoding="utf-8"))
widget = json.load(open(os.path.join(B, "orea_widget_zh-Hans.json"), encoding="utf-8"))

with open(r"ai_workspace\orea_assets\nosh_flat.txt", "w", encoding="utf-8") as f:
    for k in sorted(nosh):
        f.write("%s = %s\n" % (k, nosh[k]))

pref = collections.Counter()
for k in orea:
    pref[k.split(".")[0]] += 1
with open(r"ai_workspace\orea_assets\orea_prefix.txt", "w", encoding="utf-8") as f:
    f.write("total keys=%d\n\n" % len(orea))
    for p, n in pref.most_common():
        f.write("%-28s %4d\n" % (p, n))
    f.write("\n\n== sample per prefix ==\n")
    seen = collections.Counter()
    for k in sorted(orea):
        p = k.split(".")[0]
        if seen[p] < 6:
            seen[p] += 1
            f.write("%s = %s\n" % (k, orea[k]))
with open(r"ai_workspace\orea_assets\widget_strings.txt", "w", encoding="utf-8") as f:
    for k in sorted(widget):
        f.write("%s = %s\n" % (k, widget[k]))
print("nosh keys", len(nosh), "orea keys", len(orea), "widget keys", len(widget))
print("\n".join("%-24s %4d" % (p, n) for p, n in pref.most_common(40)))
