import json
import os
from pathlib import Path
from urllib.parse import urlparse


def run(folder):
    job = Path(folder)
    request = json.loads((job / "request.json").read_text())
    rows = []

    def update(progress):
        if progress.get("status") != "downloading":
            return
        total = progress.get("total_bytes") or progress.get("total_bytes_estimate")
        if total:
            (job / "progress").write_text(str(int(100 * progress["downloaded_bytes"] / total)))

    def collect(info):
        if not info:
            return
        if "entries" in info:
            for entry in info["entries"]:
                collect(entry)
            return
        file = job / (info["id"] + ".m4a")
        if file.is_file() and file.parent == job:
            rows.append(dict(video=info["id"], title=info.get("title") or info["id"],
                             artist=info.get("artist") or info.get("uploader") or "本機音樂",
                             album=info.get("playlist_title") or info.get("album") or info["title"]))

    try:
        import certifi
        os.environ["SSL_CERT_FILE"] = certifi.where()
        import yt_dlp
        link = request["link"]
        url = urlparse(link)
        if url.scheme != "https" or url.hostname not in {"music.youtube.com","www.youtube.com","youtube.com","m.youtube.com","youtu.be"}:
            raise ValueError("請使用 YouTube Music 或 YouTube 連結")
        opts = dict(format="bestaudio[ext=m4a]", outtmpl=str(job / "%(id)s.%(ext)s"),
                    noplaylist=request["kind"] == "Singles", quiet=True, cachedir=False,
                    fixup="never", progress_hooks=[update], ignoreerrors=True,
                    max_filesize=512*1024*1024, noprogress=True, no_warnings=True)
        if request["kind"] == "Singles":
            opts["playlist_items"] = "1"
        with yt_dlp.YoutubeDL(opts) as client:
            collect(client.extract_info(link, download=True))
        if not rows:
            raise ValueError("無可用的 M4A 音訊，請檢查連結與網路")
        result = {"songs": rows}
    except Exception as error:
        result = {"error": str(error)[:250]}
    (job / "result.json").write_text(json.dumps(result))
