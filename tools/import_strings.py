#!/usr/bin/env python3
"""
Task 8: import a translated strings CSV (from tools/export_strings.py) back into nambike_v2.html's
STRINGS_KN object literal.

For every row with a non-empty "kannada" cell, replaces that key's value inside STRINGS_KN in place.
Rows with an empty "kannada" cell are left untouched (so a partially-translated CSV is safe to import
repeatedly without erasing anything already filled in). Never touches STRINGS_EN, TEMPLATES, or anything
else in the file; never calls any translation service (CLAUDE.md: no machine translation).

Usage:
  python3 tools/import_strings.py strings.csv [-i nambike_v2.html] [-o nambike_v2.html]

By default this overwrites the input file in place; pass -o to write elsewhere instead (e.g. to review
the diff before overwriting).
"""
import argparse
import csv
import re
import sys


def escape_js_single_quoted(s):
    """Inverse of export_strings.py's unescape: turn plain text back into safe JS single-quoted string
    content (escape backslashes, single quotes, and newlines; leave everything else, including Kannada
    script, as literal UTF-8 -- the file is already UTF-8 end to end)."""
    s = s.replace("\\", "\\\\").replace("'", "\\'")
    s = s.replace("\r\n", "\\n").replace("\n", "\\n")
    return s


def extract_block_span(html, const_name):
    start = html.find(f"const {const_name}={{")
    if start == -1:
        sys.exit(f"Could not find 'const {const_name}={{' in the input file.")
    end = html.find("\n};", start)
    if end == -1:
        sys.exit(f"Could not find the closing '}};' for {const_name}.")
    return start, end + len("\n};")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("csv_path")
    ap.add_argument("-i", "--input", default="nambike_v2.html")
    ap.add_argument("-o", "--output", default=None, help="default: overwrite --input in place")
    args = ap.parse_args()

    with open(args.input, encoding="utf-8") as fh:
        html = fh.read()
    start, end = extract_block_span(html, "STRINGS_KN")
    block = html[start:end]

    with open(args.csv_path, encoding="utf-8-sig") as fh:
        rows = list(csv.DictReader(fh))

    updated, missing = 0, []
    for row in rows:
        key, kn = row.get("key", "").strip(), row.get("kannada", "")
        if not key or not kn:
            continue
        pattern = re.compile(r"(\b" + re.escape(key) + r"\s*:\s*)'(?:\\.|[^'\\])*'")
        new_value = "'" + escape_js_single_quoted(kn) + "'"
        new_block, n = pattern.subn(lambda m: m.group(1) + new_value, block, count=1)
        if n == 0:
            missing.append(key)
            continue
        block = new_block
        updated += 1

    html = html[:start] + block + html[end:]
    out_path = args.output or args.input
    with open(out_path, "w", encoding="utf-8") as fh:
        fh.write(html)

    print(f"updated {updated} key(s) in STRINGS_KN -> {out_path}")
    if missing:
        print(f"warning: {len(missing)} key(s) from the CSV were not found in STRINGS_KN: {missing}", file=sys.stderr)


if __name__ == "__main__":
    main()
