import json, re, os
B = r"ai_workspace\orea_assets\strings_json"
for name in ("nosh_zh-Hans.json", "orea_zh-Hans.json"):
    d = json.load(open(os.path.join(B, name), encoding="utf-8"))
    dotted = [k for k in d if re.match(r"^[a-z][a-zA-Z_]*(\.\w+)+$", k)]
    print("%s: total=%d dotted-keys=%d" % (name, len(d), len(dotted)))
    for k in dotted[:12]:
        print("   %s = %s" % (k, d[k]))
