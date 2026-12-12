#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""iOS CgBI (crushed) PNG -> standard PNG, plus dominant-color sampling.

iOS 打包工具会把 PNG 重新编码：IDAT 变成 raw deflate、像素还原成
premultiplied BGRA、并写入 CgBI chunk。Windows 上的看图库读不了，
这里按 Apple 的规则反向还原。
"""
import os
import struct
import sys
import zlib
from collections import Counter

BASE = os.path.join(r"C:\Users\Answers\Desktop\Orea\ai_workspace\orea_assets")


def chunks(raw):
    assert raw[:8] == b"\x89PNG\r\n\x1a\n", "not a PNG"
    o = 8
    while o + 8 <= len(raw):
        ln = struct.unpack(">I", raw[o:o + 4])[0]
        typ = raw[o + 4:o + 8]
        data = raw[o + 8:o + 8 + ln]
        yield typ, data
        o += 12 + ln


def unfilter(ftype, line, prev, bpp):
    n = len(line)
    out = bytearray(n)
    if ftype == 0:
        return bytes(line)
    for i in range(n):
        x = line[i]
        a = out[i - bpp] if i >= bpp else 0
        b = prev[i] if prev else 0
        c = prev[i - bpp] if (prev and i >= bpp) else 0
        if ftype == 1:
            x = (x + a) & 0xFF
        elif ftype == 2:
            x = (x + b) & 0xFF
        elif ftype == 3:
            x = (x + ((a + b) >> 1)) & 0xFF
        elif ftype == 4:
            p = a + b - c
            pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
            pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
            x = (x + pr) & 0xFF
        out[i] = x
    return bytes(out)


def png_chunk(typ, data):
    return struct.pack(">I", len(data)) + typ + data + struct.pack(">I", zlib.crc32(typ + data) & 0xFFFFFFFF)


def convert(path, dest):
    raw = open(path, "rb").read()
    ihdr = None
    idat = b""
    for typ, data in chunks(raw):
        if typ == b"IHDR":
            ihdr = data
        elif typ == b"IDAT":
            idat += data
    w, h, depth, ctype, comp, filt, inter = struct.unpack(">IIBBBBB", ihdr)
    if inter != 0:
        raise RuntimeError("interlaced PNG not handled: %s" % path)
    ch = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[ctype]
    bpp = ch * (depth // 8)
    # Apple: raw deflate
    try:
        data = zlib.decompress(idat, -15)
    except zlib.error:
        data = zlib.decompress(idat)
    stride = w * bpp
    rows = []
    prev = None
    o = 0
    for _ in range(h):
        ftype = data[o]
        line = data[o + 1:o + 1 + stride]
        o += 1 + stride
        cur = unfilter(ftype, line, prev, bpp)
        rows.append(cur)
        prev = cur
    # re-encode RGBA (un-premultiply if ctype==6)
    out = bytearray()
    for row in rows:
        if ctype == 6:
            px = bytearray(row)
            for i in range(0, len(px), 4):
                b, g, r, a = px[i], px[i + 1], px[i + 2], px[i + 3]
                if a and a != 255:
                    r = min(255, (r * 255) // a)
                    g = min(255, (g * 255) // a)
                    b = min(255, (b * 255) // a)
                px[i], px[i + 1], px[i + 2], px[i + 3] = r, g, b, a
            out += b"\x00" + bytes(px)
        else:
            out += b"\x00" + row
    png = b"\x89PNG\r\n\x1a\n"
    png += png_chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6 if ctype == 6 else ctype, 0, 0, 0))
    png += png_chunk(b"IDAT", zlib.compress(bytes(out), 9))
    png += png_chunk(b"IEND", b"")
    open(dest, "wb").write(png)
    return w, h, ctype


def dominant(path, top=12):
    """对已还原的 PNG 采样主色（去掉近白/近黑/全透明）。"""
    import zlib
    raw = open(path, "rb").read()
    ihdr, idat = None, b""
    for typ, data in chunks(raw):
        if typ == b"IHDR":
            ihdr = data
        elif typ == b"IDAT":
            idat += data
    w, h, depth, ctype, _, _, _ = struct.unpack(">IIBBBBB", ihdr)
    bpp = 4
    data = zlib.decompress(idat)
    stride = w * bpp
    prev, prev_row = None, None
    cnt = Counter()
    o = 0
    total = 0
    for y in range(h):
        ftype = data[o]
        line = data[o + 1:o + 1 + stride]
        o += 1 + stride
        cur = unfilter(ftype, line, prev, bpp)
        prev = cur
        if y % 3:
            continue
        for x in range(0, w, 3):
            i = x * bpp
            r, g, b, a = cur[i], cur[i + 1], cur[i + 2], cur[i + 3]
            if a < 200:
                continue
            total += 1
            if max(r, g, b) > 245 and min(r, g, b) > 240:
                continue
            if max(r, g, b) < 24:
                continue
            cnt[(r // 8 * 8, g // 8 * 8, b // 8 * 8)] += 1
    return total, [("#%02X%02X%02X" % c, n) for c, n in cnt.most_common(top)]


if __name__ == "__main__":
    names = ["AppIcon60x60@2x.png", "LS_Background@2x.png", "LS_Center@2x.png", "LS_Bottom@2x.png"]
    for n in names:
        src = os.path.join(BASE, n)
        if not os.path.exists(src):
            print("MISS", n)
            continue
        dst = os.path.join(BASE, "fixed_" + n)
        try:
            w, h, ct = convert(src, dst)
            tot, top = dominant(dst)
            print("%s -> %dx%d ctype=%d sampled=%d" % (n, w, h, ct, tot))
            print("   ", top[:8])
        except Exception as e:
            print("FAIL %s: %s" % (n, e))
