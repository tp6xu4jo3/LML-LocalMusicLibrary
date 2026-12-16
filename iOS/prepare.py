from pathlib import Path
from shutil import copyfile
import re

base = Path(__file__).resolve().parent
web = base / "Web"
web.mkdir(exist_ok=True)
desktop = base.parent / "LML.app/ui"
mobile = base.parent / "Android/ui"
for file in ("shared.js", "mark.png", "lyrics.js", "download.js", "style.css"):
    copyfile(desktop / file, web / ("desktop.css" if file == "style.css" else file))
for file in ("mobile.css", "motion.js", "mobile.js"):
    copyfile(mobile / file, web / file)
copyfile(base / "bridge.js", web / "bridge.js")
brand = re.search('<div class="brand".*?</div>', (desktop / "index.html").read_text(encoding="utf8")).group()
html = (mobile / "index.html").read_text(encoding="utf8").replace("<!--brand-->", brand)
html = html.replace('<script src="shared.js">','<script src="bridge.js"></script><script src="shared.js">')
(web / "index.html").write_text(html, encoding="utf8")

for path in (base.parent / 'Storage').glob('*.sql'):
    copyfile(path, web / path.name)
