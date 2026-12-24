from pathlib import Path
from shutil import copyfile
import re

base = Path(__file__).resolve().parent
web = base / "Web"
web.mkdir(exist_ok=True)
desktop = base.parent / "LML.app/ui"
mobile = base.parent / "Android/ui"
for file in ("variants.js", "shared.js", "mark.png", "lyrics.js", "download.js", "history.js", "licenses.js", "tour.js", "backups.js", "style.css"):
    copyfile(desktop / file, web / ("desktop.css" if file == "style.css" else file))
for file in ("mobile.css", "motion.js", "mobile.js", "sites.js", "settings.js"):
    copyfile(mobile / file, web / file)
copyfile(base / "bridge.js", web / "bridge.js")
brand = re.search('<div class="brand".*?</div>', (desktop / "index.html").read_text(encoding="utf8")).group()
html = (mobile / "index.html").read_text(encoding="utf8").replace("<!--brand-->", brand)
html = html.replace('<script src="licenses.js">','<script src="bridge.js"></script><script src="licenses.js">')
# WKWebView zooms unless the page forbids it; Android's WebView has zoom off by default.
viewport = 'content="width=device-width, initial-scale=1"'
assert viewport in html
html = html.replace(viewport, 'content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"')
(web / "index.html").write_text(html, encoding="utf8")

for path in (base.parent / 'Storage').glob('*.sql'):
    copyfile(path, web / path.name)
