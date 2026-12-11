"""Glossary: same terms in both languages, every pattern valid in a browser, and each term found in its page."""
import html
import json
import os
import re
import shutil
import subprocess

import pytest

DOCS = os.path.join(os.path.dirname(__file__), "..", "docs")
DT = re.compile(r'<dt id="(gl-[a-z]+)" data-match="([^"]+)">([^<]+)</dt><dd>([^<]+)</dd>')


def entries(path):
    return {m[0]: (html.unescape(m[1]), m[2], m[3]) for m in DT.findall(open(path, encoding="utf-8").read())}


def test_same_terms_in_english_and_french():
    en, fr = entries(os.path.join(DOCS, "index.html")), entries(os.path.join(DOCS, "fr", "index.html"))
    assert len(en) >= 15 and set(en) == set(fr)
    assert all(len(d) < 260 for _, _, d in list(en.values()) + list(fr.values()))     # short enough for a popover


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
def test_patterns_compile_in_javascript_and_match_the_page():
    for page in ("index.html", os.path.join("fr", "index.html")):
        path = os.path.join(DOCS, page)
        text = re.sub(r"<[^>]+>", " ", open(path, encoding="utf-8").read().split('id="glossary"')[0])
        pats = {k: v[0] for k, v in entries(path).items()}
        js = f"""const pats = {json.dumps(pats)}, text = {json.dumps(html.unescape(text))};
                 const miss = Object.entries(pats).filter(([k, p]) => !new RegExp(p, "iu").test(text)).map(([k]) => k);
                 console.log(JSON.stringify(miss));"""
        out = subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout
        assert json.loads(out) == [], (page, out)       # every term appears in the page it explains
