import json
d = json.load(open(r"ai_workspace\orea_assets\strings_json\orea_zh-Hans.json", encoding="utf-8"))
keys = ["Home","Nutrition","Activity","Workouts","Me","Settings","Setting","Statistics","Statistics_","TabBarAdd Workouts","ActivityTitle Workouts","Meal","Nutrition","AI Diet Insights","Weekly Overview","This Week","Badges & Motivation","Presentation Mode","Export Database","Import Database","Clear All Data","Optimize Photo Storage","Sticker Style","Guided Mode","Training Mode","Select Mode","Log Mode","Log Meals with Text Descriptions","Free scan limit reached","Unlock Full Access","Product","Per year","Per month","3-Day Free Trial"]
for k in keys:
    print("%-34s -> %s" % (k, d.get(k, "<absent>")))
