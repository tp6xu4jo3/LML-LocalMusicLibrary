import json
import os
import sys
import time
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlparse


@lru_cache
def register_ios_runtime():
    import lml_js
    from yt_dlp.extractor.youtube.jsc._builtin.ejs import EJSBaseJCP
    from yt_dlp.extractor.youtube.jsc.provider import register_provider
    from yt_dlp.extractor.youtube.pot._provider import BuiltinIEContentProvider

    @register_provider
    class JavaScriptCoreJCP(EJSBaseJCP, BuiltinIEContentProvider):
        PROVIDER_NAME = JS_RUNTIME_NAME = "javascriptcore"

        def is_available(self):
            return self._available

        def _run_js_runtime(self, stdin, /):
            return lml_js.evaluate("globalThis.console={log:x=>x};\n" + stdin)


# Formats iOS plays without FFmpeg. A site that only has an MP4 or MOV video gives that file,
# and the app takes its audio out (Downloads.swift); WebM and Opus-only sites cannot be used.
AUDIO = ("m4a", "mp3", "flac", "wav")
VIDEO = ("mp4", "mov")
FORMAT = "/".join(["bestaudio[ext=%s]" % e for e in AUDIO] + ["best[ext=%s]" % e for e in VIDEO])


def run(folder):
    job = Path(folder)
    request = json.loads((job / "request.json").read_text())
    rows, failed = [], []
    cancelled = False

    def stop():
        # "取消" in the app writes this file; the download ends at the next check.
        if (job / "cancel").exists():
            raise yt_dlp.utils.DownloadCancelled("已取消")

    def update(progress):
        # "暫停" in the app writes this file; the download waits here until it is gone.
        if progress.get("status") == "finished":
            # Kept as soon as it is done, so a cancel later on still brings in the songs finished.
            add(progress.get("info_dict") or {}, progress.get("filename"))
            return
        while (job / "pause").exists():
            stop()
            time.sleep(0.3)
        stop()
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
        add(info, (info.get("requested_downloads") or [{}])[0].get("filepath"))

    def add(info, done):
        file = Path(done) if done else None
        if not file or not file.is_file() or file.parent != job or file.suffix[1:].lower() not in AUDIO + VIDEO:
            return
        if not info.get("id") or any(row["file"] == file.name for row in rows):
            return
        site = info.get("extractor_key") or "Youtube"
        # YouTube ids stay bare, as before 2.1.3; ids from other sites carry the site's name.
        video = info["id"] if site == "Youtube" else site.lower() + ":" + str(info["id"])
        rows.append(dict(video=video, file=file.name, title=info.get("title") or str(info["id"]),
                         artist=info.get("artist") or info.get("uploader") or "本機音樂",
                         album=info.get("playlist_title") or info.get("album") or info.get("title") or "下載",
                         acodec=str(info.get("acodec") or ""), abr=str(info.get("abr") or "")))

    try:
        import certifi
        os.environ["SSL_CERT_FILE"] = certifi.where()
        import yt_dlp
        if sys.platform == "ios":
            register_ios_runtime()
        # One link per line, downloaded in turn; repeats are skipped.
        links = list(dict.fromkeys(x for x in request["link"].split() if x))[:50]
        if not links:
            raise ValueError("請貼上連結")
        opts = dict(format=FORMAT, outtmpl=str(job / "%(id).80B.%(ext)s"),
                    noplaylist=request["kind"] == "Singles", quiet=True, cachedir=False,
                    fixup="never", progress_hooks=[update], ignoreerrors=True,
                    max_filesize=512*1024*1024, noprogress=True, no_warnings=True)
        if request["kind"] == "Singles":
            opts["playlist_items"] = "1"
        for n, link in enumerate(links, 1):
            if (job / "cancel").exists():
                cancelled = True
                break
            label = "第 %d 個連結：" % n if len(links) > 1 else ""
            (job / "link").write_text("%d/%d" % (n, len(links)))
            if urlparse(link).scheme != "https" or '"' in link:
                failed.append(label + "請貼上 https:// 開頭的連結")
                continue
            before = len(rows)
            try:
                with yt_dlp.YoutubeDL(opts) as client:
                    collect(client.extract_info(link, download=True))
            except yt_dlp.utils.DownloadCancelled:
                cancelled = True
                break
            except Exception as error:
                failed.append(label + str(error)[:200])
                continue
            if len(rows) == before:
                failed.append(label + "此網站沒有 iPhone 能使用的音訊格式，請用電腦版或 Android 下載")
        if not rows:
            raise ValueError("已取消" if cancelled else "\n".join(failed[:5]) or "沒有可用的音訊，請檢查連結與網路")
        result = {"songs": rows, "failed": failed, "cancelled": cancelled}
    except Exception as error:
        result = {"error": str(error)[:600]}
    (job / "result.json").write_text(json.dumps(result))
