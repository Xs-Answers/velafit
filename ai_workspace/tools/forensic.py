#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Orea IPA forensic helper (read-only).

Outputs into ai_workspace/orea_assets/:
  strings_json/*.json   binary .strings -> JSON
  structure.txt         JSON key-structure summary
  palette.csv           Lottie palette frequency (per file)
  lottie_png/*.png      base64 bitmaps embedded in Lottie
  lottie_summary.txt    per-file Lottie stats
  car_probe.txt         Assets.car header + string scan
"""
import base64
import json
import os
import plistlib
import re
import struct
import sys
from collections import Counter

ROOT = r"C:\Users\Answers\Desktop\Orea"
OUT = os.path.join(ROOT, "ai_workspace", "orea_assets")
IPA_DIR = os.path.join(ROOT, "ai_workspace", "_ipa")


def hexof(rgb):
    r, g, b = [max(0, min(255, int(round(v * 255)))) for v in rgb[:3]]
    return "#%02X%02X%02X" % (r, g, b)


# ---------- A. binary .strings -> json ----------
def strings_to_json():
    pairs = [
        (os.path.join(OUT, "zh-Hans.lproj__Localizable.strings"), "orea_zh-Hans"),
        (os.path.join(IPA_DIR, "Nosh_zh-Hans.strings"), "nosh_zh-Hans"),
        (os.path.join(OUT, "PlugIns__Orea_WidgetExtension.appex__zh-Hans.lproj__Localizable.strings"),
         "orea_widget_zh-Hans"),
    ]
    os.makedirs(os.path.join(OUT, "strings_json"), exist_ok=True)
    log = []
    for path, name in pairs:
        if not os.path.exists(path):
            log.append("MISS " + path)
            continue
        with open(path, "rb") as f:
            raw = f.read()
        try:
            data = plistlib.loads(raw)
            flat = {str(k): v for k, v in data.items() if isinstance(v, str)}
            dest = os.path.join(OUT, "strings_json", name + ".json")
            with open(dest, "w", encoding="utf-8") as f:
                json.dump(flat, f, ensure_ascii=False, indent=1, sort_keys=True)
            log.append("OK %s -> %s (%d keys)" % (os.path.basename(path), dest, len(flat)))
        except Exception as e:
            log.append("FAIL %s: %s" % (path, e))
    return log


# ---------- B. JSON structure ----------
def describe(node, path="$", depth=0, maxdepth=4, lines=None):
    lines = lines if lines is not None else []
    pad = "  " * depth
    if isinstance(node, dict):
        lines.append("%s%s {} keys=%d: %s" % (pad, path, len(node), ", ".join(list(node.keys())[:14])))
        if depth < maxdepth:
            for k, v in list(node.items())[:14]:
                describe(v, str(k), depth + 1, maxdepth, lines)
    elif isinstance(node, list):
        lines.append("%s%s [] len=%d" % (pad, path, len(node)))
        if node and depth < maxdepth:
            describe(node[0], "[0]", depth + 1, maxdepth, lines)
    else:
        s = repr(node)
        if len(s) > 120:
            s = s[:117] + "..."
        lines.append("%s%s = %s" % (pad, path, s))
    return lines


def load_json_tolerant(path):
    with open(path, encoding="utf-8") as f:
        raw = f.read()
    try:
        return json.loads(raw), "strict"
    except json.JSONDecodeError as e:
        fixed = re.sub(r",(\s*[\]\}])", r"\1", raw)
        return json.loads(fixed), "fixed-trailing-comma(%s)" % e.msg


STRUCT_TARGETS = [
    "food_bank.csv", "BreakdownData.json",
    "Training_Intensity_New_1.json", "Training_Intensity_New_2.json",
    "Training_Intensity_New_3.json", "Training_Intensity_New_4.json",
    "Training_Intensity_New_5.json",
    "Onboarding_Plan.json", "Onboarding_Scan_Cn.json", "Onboarding_Activity_Cn.json",
    "Onboarding_Workout_Cn.json", "Onboarding_Building_1.json", "Onboarding_Building_2.json",
    "Onboarding_AppleHealth.json", "Setting_AppleHealth.json",
    "PosterTemplates.json", "Pro.json", "Subscription_Button.json", "LaunchScreen.json",
    "TextResult.json", "WorkoutPlan_Import.json",
    "PresentationConfigSample.json", "PresentationActivityConfigSample.json",
    "PresentationWorkoutConfigSample.json",
]


def structure_dump():
    out = []
    for t in STRUCT_TARGETS:
        p = os.path.join(OUT, t)
        if not os.path.exists(p):
            out.append("### %s  MISSING\n" % t)
            continue
        if t.endswith(".csv"):
            with open(p, encoding="utf-8-sig") as f:
                head = next(f).rstrip("\n")
            out.append("### %s  CSV header=%s\n" % (t, head))
            continue
        try:
            data, how = load_json_tolerant(p)
        except Exception as e:
            out.append("### %s  PARSE FAIL: %s\n" % (t, e))
            continue
        out.append("### %s  (%.1f KB) [%s]\n" % (t, os.path.getsize(p) / 1024, how))
        out.extend(describe(data))
        out.append("")
    dest = os.path.join(OUT, "structure.txt")
    with open(dest, "w", encoding="utf-8") as f:
        f.write("\n".join(out))
    return dest


# ---------- C/D. Lottie palette + embedded bitmaps ----------
LOTTIE_FILES = [
    "Pro.json", "PosterTemplates.json", "Subscription_Button.json", "LaunchScreen.json",
    "Onboarding_Plan.json", "Onboarding_Scan_Cn.json", "Onboarding_Activity_Cn.json",
    "Onboarding_Workout_Cn.json", "Onboarding_Building_1.json", "Onboarding_Building_2.json",
    "Onboarding_AppleHealth.json", "Setting_AppleHealth.json", "TextResult.json",
]


def walk_colors(node, found):
    if isinstance(node, dict):
        if node.get("ty") in ("fl", "st", "gf") and isinstance(node.get("c"), dict):
            c = node["c"]
            k = c.get("k")
            kind = {"fl": "fill", "st": "stroke", "gf": "gradient"}[node["ty"]]
            if isinstance(k, list) and len(k) in (3, 4) and all(isinstance(x, (int, float)) for x in k):
                found.append((tuple(k[:3]), kind))
            elif isinstance(k, list):
                for kf in k:
                    if isinstance(kf, dict) and isinstance(kf.get("s"), list) and len(kf["s"]) >= 3:
                        found.append((tuple(kf["s"][:3]), kind + "-animated"))
        for v in node.values():
            walk_colors(v, found)
    elif isinstance(node, list):
        for v in node:
            walk_colors(v, found)


def png_size(data):
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", data[16:24])
    return None, None


def lottie():
    rows, summary = [], []
    pngdir = os.path.join(OUT, "lottie_png")
    os.makedirs(pngdir, exist_ok=True)
    for name in LOTTIE_FILES:
        p = os.path.join(OUT, name)
        if not os.path.exists(p):
            alt = os.path.join(OUT, name.replace("_Cn", ""))
            if os.path.exists(alt):
                p = alt
            else:
                summary.append("%s MISSING" % name)
                continue
        data, how = load_json_tolerant(p)
        found = []
        walk_colors(data, found)
        cnt = Counter(found)
        total = sum(cnt.values())
        for (rgb, kind), n in cnt.most_common(14):
            rows.append("%s\t%s\t%s\t%d\t%.1f%%" % (os.path.basename(p), hexof(rgb), kind, n,
                                                    100.0 * n / total if total else 0))
        n_png, dims = 0, []
        assets = data.get("assets", []) if isinstance(data, dict) else []
        for a in assets if isinstance(assets, list) else []:
            pstr = a.get("p") if isinstance(a, dict) else None
            if isinstance(pstr, str) and pstr.startswith("data:image/"):
                try:
                    raw = base64.b64decode(pstr.split(",", 1)[1])
                except Exception:
                    continue
                n_png += 1
                w, h = png_size(raw)
                if w:
                    dims.append("%sx%s" % (w, h))
                fn = os.path.join(pngdir, "%s__%s.png" % (os.path.splitext(os.path.basename(p))[0],
                                                          a.get("id", n_png)))
                with open(fn, "wb") as f:
                    f.write(raw)
        cw = data.get("w", "-") if isinstance(data, dict) else "-"
        ch = data.get("h", "-") if isinstance(data, dict) else "-"
        summary.append("%s [%s]: colors=%d distinct=%d images=%d dims=%s canvas=%sx%s"
                       % (os.path.basename(p), how, total, len(cnt), n_png,
                          ",".join(dims[:6]), cw, ch))
    with open(os.path.join(OUT, "palette.csv"), "w", encoding="utf-8") as f:
        f.write("file\thex\tkind\tcount\tshare\n" + "\n".join(rows))
    with open(os.path.join(OUT, "lottie_summary.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(summary))
    return summary


# ---------- E. Assets.car probe ----------
def car_probe():
    car = os.path.join(OUT, "Assets.car")
    out = []
    if not os.path.exists(car):
        out.append("Assets.car not localized locally; structure probe skipped")
    else:
        with open(car, "rb") as f:
            blob = f.read()
        head = blob[:32]
        magic = head[:8]
        ver, nblocks, idx_off, idx_len, vars_off, vars_len = struct.unpack(">6I", head[8:32])
        out.append("magic=%r version=%d numberOfBlocks=%d indexOffset=%d indexLength=%d varsOffset=%d varsLength=%d"
                   % (magic.decode("latin1"), ver, nblocks, idx_off, idx_len, vars_off, vars_len))
        out.append("file_size=%d nblocks*8=%d" % (len(blob), nblocks * 8))
        entries = []
        for i in range(min(nblocks, 8192)):
            o = idx_off + i * 8
            if o + 8 > len(blob):
                break
            entries.append(struct.unpack(">II", blob[o:o + 8]))
        out.append("index_entries_parsed=%d first5=%s" % (len(entries), entries[:5]))
        for lit in (b"BOMStore", b"CARS", b"REND", b"IMET", b"RENDITIONS", b"KEYFORMAT",
                    b"APPEARANCEKEYS", b"GLOBALS", b"\x89PNG", b"bvx2", b"bvx1"):
            out.append("occurrences %-16r = %d" % (lit, blob.count(lit)))
        pat = re.compile(rb"[\x20-\x7e]{4,64}")
        names = set()
        for m in pat.finditer(blob):
            s = m.group().decode("latin1")
            if re.search(r"(imageset|appiconset|@[23]x|\.png$|icon)|^[a-z0-9_]{6,}$", s, re.I):
                names.add(s)
        out.append("ascii_candidate_names=%d" % len(names))
        out.append("sample=%s" % sorted(names)[:60])
    dest = os.path.join(OUT, "car_probe.txt")
    with open(dest, "w", encoding="utf-8") as f:
        f.write("\n".join(out))
    return dest


if __name__ == "__main__":
    task = sys.argv[1] if len(sys.argv) > 1 else "all"
    if task in ("all", "strings"):
        print("[A]")
        print("\n".join(strings_to_json()))
    if task in ("all", "struct"):
        print("[B] " + structure_dump())
    if task in ("all", "lottie"):
        print("[C/D]")
        print("\n".join(lottie()))
    if task in ("all", "car"):
        print("[E] " + car_probe())
