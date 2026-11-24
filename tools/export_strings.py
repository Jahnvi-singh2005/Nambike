#!/usr/bin/env python3
"""
Task 8: export every STRINGS key from nambike_v2.html to a CSV for a native-speaker translator.

Reads the STRINGS_EN and STRINGS_KN object literals (both `key:'value',` pairs, one or more per line)
and writes columns: key, english, kannada, context. "context" is a best-effort label: the nearest
preceding `//` comment in the STRINGS_EN block, which in practice names the screen/part each group of
keys belongs to (e.g. "Part A1: welcome + consent...", "Task 5: researcher view...").

Usage:
  python3 tools/export_strings.py [-i nambike_v2.html] [-o strings.csv]

The translator fills in the "kannada" column (leaving a cell blank keeps the English fallback); hand the
CSV back to tools/import_strings.py to write it into nambike_v2.html's STRINGS_KN.
"""
import argparse
import csv
import re
import sys

KEY_VALUE_RE = re.compile(r"([A-Za-z_][A-Za-z0-9_]*)\s*:\s*'((?:\\.|[^'\\])*)'")


def extract_block(html, const_name):
    start = html.find(f"const {const_name}={{")
    if start == -1:
        sys.exit(f"Could not find 'const {const_name}={{' in the input file.")
    # Find the matching closing "};" at the start of a line (the object literal's own close).
    end = html.find("\n};", start)
    if end == -1:
        sys.exit(f"Could not find the closing '}};' for {const_name}.")
    return html[start:end]


def parse_pairs_with_context(block):
    """Returns [(key, value, context), ...] in file order. context is the nearest preceding '//' comment
    line (its text, stripped), or '' if none yet seen in this block."""
    out = []
    context = ""
    for line in block.split("\n"):
        stripped = line.strip()
        if stripped.startswith("//"):
            context = stripped.lstrip("/").strip()
            continue
        for m in KEY_VALUE_RE.finditer(line):
            out.append((m.group(1), m.group(2), context))
    return out


def unescape_js_single_quoted(s):
    """Turn the JS-escaped string content back into plain text for the CSV (so a translator reads
    "Hello" rather than "Hello", and \\uXXXX / \\u{X...} escapes as actual characters)."""
    def repl(m):
        esc = m.group(1)
        if esc == "n":
            return "\n"
        if esc == "'":
            return "'"
        if esc == "\\":
            return "\\"
        if esc.startswith("u{"):
            return chr(int(esc[2:-1], 16))
        if esc.startswith("u"):
            return chr(int(esc[1:5], 16))
        return esc
    return re.sub(r"\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|.)", repl, s)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("-i", "--input", default="nambike_v2.html")
    ap.add_argument("-o", "--output", default="strings.csv")
    args = ap.parse_args()

    with open(args.input, encoding="utf-8") as fh:
        html = fh.read()

    en_block = extract_block(html, "STRINGS_EN")
    kn_block = extract_block(html, "STRINGS_KN")
    en_pairs = parse_pairs_with_context(en_block)
    kn_values = dict((k, v) for k, v, _ in parse_pairs_with_context(kn_block))

    rows = []
    for key, en_value, context in en_pairs:
        kn_raw = kn_values.get(key, "")
        rows.append({
            "key": key,
            "english": unescape_js_single_quoted(en_value),
            "kannada": unescape_js_single_quoted(kn_raw),
            "context": context,
        })

    with open(args.output, "w", newline="", encoding="utf-8-sig") as fh:  # BOM so Excel shows Kannada correctly
        w = csv.DictWriter(fh, fieldnames=["key", "english", "kannada", "context"])
        w.writeheader()
        w.writerows(rows)

    filled = sum(1 for r in rows if r["kannada"])
    print(f"wrote {len(rows)} rows to {args.output} ({filled} already have a Kannada value)")


if __name__ == "__main__":
    main()
