import json, os
d = json.load(open(r"ai_workspace\orea_assets\strings_json\orea_zh-Hans.json", encoding="utf-8"))
with open(r"ai_workspace\orea_assets\orea_flat.txt", "w", encoding="utf-8") as f:
    for k in sorted(d, key=lambda s: s.lower()):
        f.write("%s\t%s\n" % (k.replace("\n", "\\n"), d[k].replace("\n", "\\n")))
print(len(d))
