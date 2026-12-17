"""The Jarvis screen: a local web page (127.0.0.1 only) shown full-window in its own Chrome window.

The listener tells the page "wake"; the page plays the chime + briefing with the orb and captions,
then asks the listener to open the workspace apps listed in config.json.
"""

from __future__ import annotations

import json
import os
import queue
import re
import sqlite3
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
UI = os.path.join(HERE, "ui", "index.html")
CONFIG = os.path.join(HERE, "config.json")
CACHE = os.path.join(HERE, "cache")
DIGEST_DB = os.path.expanduser("~/.openjarvis/digest.db")
OJ_PY = os.path.expanduser("~/.openjarvis/.venv/bin/python")
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
CHROME_PROFILE = os.path.join(os.path.dirname(HERE), "chrome-jarvis-screen")   # next to this folder
PORT = 8765

DEFAULT_CONFIG = {
    "weather": {"label": "Berlin", "lat": 52.52, "lon": 13.40},
    "outro_text": "Opening your workspace.",
    "voice_id": "am_michael",
    "apps": [
        {"label": "Calendar", "open": ["-a", "Calendar"]},
        {"label": "Gmail", "open": ["-a", "Google Chrome", "https://mail.google.com/"]},
        {"label": "Instagram", "open": ["-a", "Google Chrome", "https://www.instagram.com/"]},
        {"label": "Music", "open": ["-a", "Music"]},
    ],
}


def load_config() -> dict:
    if not os.path.exists(CONFIG):
        with open(CONFIG, "w") as f:
            json.dump(DEFAULT_CONFIG, f, indent=2)
    with open(CONFIG) as f:
        return json.load(f)


def latest_digest() -> tuple[str, str | None]:
    """(text, audio_path) of the newest briefing: Jarvis's own (cache/) first, else OpenJarvis's digest."""
    txt, wav = os.path.join(CACHE, "briefing.txt"), os.path.join(CACHE, "briefing.wav")
    if os.path.exists(txt) and os.path.exists(wav):
        return open(txt).read(), wav
    try:
        con = sqlite3.connect(f"file:{DIGEST_DB}?mode=ro", uri=True)
        row = con.execute("select text, audio_path from digests order by id desc limit 1").fetchone()
        con.close()
        if row:
            return row[0], row[1] if row[1] and os.path.exists(row[1]) else None
    except sqlite3.Error:
        pass
    return "", None


def ensure_outro(cfg: dict) -> str | None:
    """Speak the outro line once with the same local Kokoro voice and cache it."""
    os.makedirs(CACHE, exist_ok=True)
    text = cfg.get("outro_text", DEFAULT_CONFIG["outro_text"])
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:40]
    path = os.path.join(CACHE, f"outro-{slug}-{cfg.get('voice_id', 'am_michael')}.wav")
    if os.path.exists(path):
        return path
    code = (
        "import sys\n"
        "from openjarvis.speech._tts_discovery import get_tts_backend\n"
        "tts = get_tts_backend('kokoro')\n"
        "r = tts.synthesize(sys.argv[1], voice_id=sys.argv[2])\n"
        "open(sys.argv[3], 'wb').write(r.audio)\n"
    )
    env = dict(os.environ)
    res = subprocess.run([OJ_PY, "-I", "-c", code, text, cfg.get("voice_id", "am_michael"), path],
                         env=env, capture_output=True, text=True)
    return path if res.returncode == 0 and os.path.exists(path) else None


class Screen:
    def __init__(self, hint: str):
        self.cfg = load_config()
        self.hint = hint
        self.clients: list[queue.Queue] = []
        self.lock = threading.Lock()
        self.done = threading.Event()
        self.triggers: queue.Queue = queue.Queue()
        self.chrome: subprocess.Popen | None = None
        self.answer = {"text": "", "heard": "", "wav": None}
        self.outro = ensure_outro(self.cfg)
        self.server = ThreadingHTTPServer(("127.0.0.1", PORT), self._handler())
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    # ---- page <-> listener ----
    def connected(self) -> bool:
        with self.lock:
            return bool(self.clients)

    def wake(self, timeout: float = 120) -> bool:
        """Run the sequence on the page; True when the page finished it."""
        self.done.clear()
        with self.lock:
            for q in self.clients:
                q.put(("wake", "1"))
        return self.done.wait(timeout)

    def send(self, ev: str, data: str = "1") -> None:
        data = data.replace("\n", " ")
        with self.lock:
            for q in self.clients:
                q.put((ev, data))

    def say(self, text: str, heard: str, wav: str | None, timeout: float = 90) -> bool:
        """Show + speak one answer on the page; True when it finished."""
        self.answer = {"text": text, "heard": heard, "wav": wav}
        self.done.clear()
        self.send("answer")
        return self.done.wait(timeout)

    def open_apps(self) -> None:
        for app in self.cfg.get("apps", []):
            subprocess.Popen(["open", *app["open"]], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            time.sleep(0.7)

    # ---- window ----
    def launch(self) -> None:
        if not os.path.exists(CHROME):
            print(f"Open http://127.0.0.1:{PORT} in your browser to see the Jarvis screen.")
            return
        self.kill_windows()                      # never two Jarvis screens at once
        w, h = screen_size()
        self.chrome = subprocess.Popen([
            CHROME, f"--user-data-dir={CHROME_PROFILE}", f"--app=http://127.0.0.1:{PORT}/",
            "--autoplay-policy=no-user-gesture-required", "--no-first-run", "--no-default-browser-check",
            "--window-position=0,0", f"--window-size={w},{h}", "--disable-features=Translate",
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    @staticmethod
    def kill_windows() -> None:
        subprocess.run(["pkill", "-f", f"user-data-dir={CHROME_PROFILE}"], stderr=subprocess.DEVNULL)
        time.sleep(0.5)

    @staticmethod
    def window_open() -> bool:
        return subprocess.run(["pgrep", "-f", f"user-data-dir={CHROME_PROFILE}"], stdout=subprocess.DEVNULL).returncode == 0

    def close(self) -> None:
        self.kill_windows()
        self.server.shutdown()

    def _handler(self):
        screen = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):  # keep the terminal clean
                pass

            def _send(self, body: bytes, ctype: str, code: int = 200):
                self.send_response(code)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(body)

            def _file(self, path: str | None, ctype: str):
                if not path or not os.path.exists(path):
                    return self._send(b"not found", "text/plain", 404)
                with open(path, "rb") as f:
                    self._send(f.read(), ctype)

            def do_GET(self):
                p = self.path.split("?")[0]
                if p == "/":
                    return self._file(UI, "text/html; charset=utf-8")
                if p == "/state":
                    text, _ = latest_digest()
                    st = {"text": text, "hint": screen.hint, "answer": screen.answer["text"],
                          "heard": screen.answer["heard"], "weather": screen.cfg.get("weather"),
                          "apps": [a["label"] for a in screen.cfg.get("apps", [])]}
                    return self._send(json.dumps(st).encode(), "application/json")
                if p == "/audio/briefing.wav":
                    return self._file(latest_digest()[1], "audio/wav")
                if p == "/audio/answer.wav":
                    return self._file(screen.answer["wav"], "audio/wav")
                if p == "/audio/outro.wav":
                    return self._file(screen.outro, "audio/wav")
                if p == "/events":
                    self.send_response(200)
                    self.send_header("Content-Type", "text/event-stream")
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    q: queue.Queue = queue.Queue()
                    with screen.lock:
                        screen.clients.append(q)
                    try:
                        self.wfile.write(b"event: hello\ndata: 1\n\n")
                        self.wfile.flush()
                        while True:
                            try:
                                ev, data = q.get(timeout=15)
                                self.wfile.write(f"event: {ev}\ndata: {data}\n\n".encode())
                            except queue.Empty:
                                self.wfile.write(b": ping\n\n")
                            self.wfile.flush()
                    except (BrokenPipeError, ConnectionResetError):
                        pass
                    finally:
                        with screen.lock:
                            screen.clients.remove(q)
                    return
                self._send(b"not found", "text/plain", 404)

            def do_POST(self):
                p = self.path.split("?")[0]
                if p == "/opening":
                    threading.Thread(target=screen.open_apps, daemon=True).start()
                elif p == "/done":
                    screen.done.set()
                elif p == "/trigger":
                    screen.triggers.put("Space key")
                self._send(b"ok", "text/plain")

        return H


def screen_size() -> tuple[int, int]:
    """Main display size in points (Retina pixels / 2)."""
    try:
        out = subprocess.run(["system_profiler", "SPDisplaysDataType"], capture_output=True, text=True).stdout
        m = re.search(r"Resolution: (\d+) x (\d+)( Retina)?", out)
        if m:
            div = 2 if m.group(3) else 1
            return int(m.group(1)) // div, int(m.group(2)) // div
    except OSError:
        pass
    return 1440, 900
