"""Share previews: Open Graph and Twitter/X tags on the published pages (run after regenerating a page).

The images (docs/img/qml-og-*.png, 1200x630) were rendered from the site itself: the decision boundary is the one
the in-browser demo learned. python tools/share_meta.py
"""
import html, os, re
DOCS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs")
PAGES = [
 (os.path.join(DOCS, "index.html"), "qml-arena", "https://gabriel-esilv.github.io/qml-arena/", "img/qml-og-en.png", "en",
  "qml-arena: a quantum neural network trains before your eyes; next to it, the decision boundary a 2-qubit circuit learned live in the browser"),
 (os.path.join(DOCS, "fr", "index.html"), "qml-arena", "https://gabriel-esilv.github.io/qml-arena/fr/", "img/qml-og-fr.png", "fr",
  "qml-arena : un réseau de neurones quantique s'entraîne sous vos yeux ; à côté, la frontière de décision apprise en direct par un circuit à 2 qubits"),
]
BLOCK = re.compile(r"\n<!-- share -->.*?<!-- /share -->", re.S)
for path, site, url, img, lang, alt in PAGES:
    s = open(path, encoding="utf-8").read()
    s = BLOCK.sub("", s)
    title = html.unescape(re.search(r"<title>(.*?)</title>", s, re.S).group(1).strip())
    m = re.search(r'<meta name="description" content="([^"]*)"\s*/?>', s)
    desc = html.unescape(m.group(1)) if m else title
    base = url.split(site + "/")[0] + site + "/"
    e = lambda x: html.escape(x, quote=True)
    tags = [("property", "og:type", "website"), ("property", "og:site_name", site), ("property", "og:title", title),
            ("property", "og:description", desc), ("property", "og:url", url), ("property", "og:image", base + img),
            ("property", "og:image:width", "1200"), ("property", "og:image:height", "630"), ("property", "og:image:alt", alt),
            ("property", "og:locale", "en_US" if lang == "en" else "fr_FR"), ("property", "og:locale:alternate", "fr_FR" if lang == "en" else "en_US"),
            ("name", "twitter:card", "summary_large_image"), ("name", "twitter:image:alt", alt)]
    block = "\n<!-- share -->\n" + "\n".join(f'<meta {a}="{k}" content="{e(v)}">' for a, k, v in tags) + "\n<!-- /share -->"
    anchor = m.group(0) if m else re.search(r"<title>.*?</title>", s, re.S).group(0)
    s = s.replace(anchor, anchor + block, 1)
    open(path, "w", encoding="utf-8").write(s)
    print(os.path.relpath(path, DOCS), "->", base + img)
